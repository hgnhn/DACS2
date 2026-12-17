import { dispatch } from '../src/shifts.js';
import { TOTP } from 'otpauth';
import { describe, it, beforeAll, afterAll, expect, vi } from 'vitest';
import request from 'supertest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { captchaText } from '../src/captcha.js';
import { createApp } from '../src/app.js';
import { migrate } from '../scripts/migrate.js';
import { nextScan, queueDue } from '../src/recommendations.js';
import { rank, match } from '../src/matching.js';
import { config } from '../src/config.js';
import { renderPdf } from '../src/resume.js';
import { supervise } from '../src/governance.js';
import { loadEncoder } from '../src/semantic.js';

const url = process.env.TEST_DATABASE_URL;
if (
  url &&
  (!new URL(url).pathname.endsWith('_test') ||
    new URL(url).pathname === new URL(config.databaseUrl).pathname)
)
  throw Error('Test database required');
it('schedules scans in Vietnam across the day boundary', () => {
  const t = new Date('2026-12-17T01:00:00Z');
  expect(nextScan('daily', t).toISOString()).toBe('2026-12-18T01:00:00.000Z');
  expect(nextScan('frequent', t).toISOString()).toBe('2026-12-17T05:00:00.000Z');
  expect(nextScan('frequent', new Date('2026-12-17T13:00:00Z')).toISOString()).toBe(
    '2026-12-18T01:00:00.000Z',
  );
});
it('directional skill matching, location and mandatory qualifications', () => {
  const p = { skills: ['Làm vườn'], preferences: { cities: ['DN'], years: 2 } },
    j = { city_id: 'DN', title: 'Tưới nước cho cây', required_experience: 1 };
  expect(rank(p, j).score).toBeGreaterThanOrEqual(85);
  expect(rank(p, { ...j, required_certificate: 'Chứng chỉ' }).score).toBeLessThan(70);
  expect(
    rank(
      { ...p, verified_certificates: ['Chứng chỉ'] },
      { ...j, required_certificate: 'chứng chỉ' },
    ).score,
  ).toBeGreaterThanOrEqual(85);
  expect(rank(p, { ...j, city_id: 'HN' })).toBeNull();
  expect(rank({ ...p, skills: ['Java'] }, j, 0.93)).toBeNull();
  expect(rank({ ...p, skills: ['Tưới cây'] }, { ...j, title: 'Làm vườn' }).score).toBeLessThan(70);
});
describe.skipIf(!url)('Marketplace integration', () => {
  let cvDirectory, db, app, c, e, root, dn, hn, city, job, listing, invitation, cv, order;
  const password = 'TestPassword123!',
    run = randomUUID(),
    prefix = '/api/v1';
  const write = async (agent, path, body = {}, method = 'post') => {
    const csrf = (await agent.get(prefix + '/auth/csrf')).body.data.token;
    const answer =
      path === '/auth/login'
        ? captchaText((await get(agent, '/auth/challenge?action=login')).id)
        : null;
    const call = agent[method](prefix + path).set('X-CSRF-Token', csrf);
    if (answer) call.set('X-Challenge', answer);
    return call.send(body);
  };
  const get = async (a, path) => (await a.get(prefix + path)).body.data;
  async function register(role, label, instance = app) {
    const a = request.agent(instance),
      email = run + label + '@test.local';
    const { id, image } = await get(a, '/auth/challenge'),
      { token } = await get(a, '/auth/csrf');
    const result = await a
      .post(prefix + '/auth/register')
      .set('X-CSRF-Token', token)
      .set('X-Challenge', captchaText(id))
      .send({ name: 'Test ' + label, role, password, email });
    expect(result.status).toEqual(201);
    a.uid = result.body.data.id;
    expect(
      (await write(a, role === 'candidate' ? '/me/profile/export' : '/employer/verification'))
        .status,
    ).toBe(403);
    expect(image).toMatch(/^data:image\/png;base64,/);
    expect(result.body.data.verified).toBe(false);
    expect(
      (await a.get(prefix + (role === 'candidate' ? '/me/profile' : '/employer/jobs'))).body.error
        .code,
    ).toBe('EMAIL_UNVERIFIED');
    const code = (await get(a, '/me/verification')).demoCode;
    expect(code).toMatch(/^\d{6}$/);
    expect((await write(a, '/auth/resend-verification')).status).toBe(429);
    expect((await write(a, '/auth/verify-email', { code: '000000' })).status).toBe(422);
    expect((await write(a, '/auth/verify-email', { code })).status).toBe(200);
    expect((await write(a, '/auth/verify-email', { code })).status).toBe(422);
    return a;
  }
  async function verifyNumber(a, phone) {
    const sent = await write(a, '/me/phone/request', { phone });
    expect(sent.status).toBe(200);
    const code = sent.body.data.demoCode;
    expect((await write(a, '/me/phone/verify', { phone, code })).status).toBe(200);
  }
  async function admin(label, code) {
    const a = request.agent(app),
      email = run + label + '@test.local';
    const result = await db.query(
      "INSERT INTO users(email,name,role,password_hash,verified_at) SELECT $2,'Test','admin',password_hash,now() FROM users WHERE id=$1 RETURNING id",
      [c.uid, email],
    );
    a.uid = result.rows[0].id;
    await db.query(
      'INSERT INTO admin_assignments(user_id,level,city_id) VALUES($1,$2,(SELECT id FROM cities WHERE code=$3))',
      [a.uid, code ? 'city' : 'root', code],
    );
    expect((await write(a, '/auth/login', { email, password })).body.data).toEqual({
      mfaRequired: true,
    });
    expect((await a.get(prefix + '/admin/overview')).status).toBe(401);
    const mfa = await get(a, '/auth/admin-mfa');
    expect(mfa.qr).toMatch(/^data:image\/png/);
    a.secret = mfa.secret;
    a.email = email;
    a.code = new TOTP({ secret: mfa.secret }).generate();
    const verified = await write(a, '/auth/admin-mfa', { code: a.code });
    expect(verified.status).toBe(200);
    a.codes = verified.body.data.recoveryCodes;
    expect(a.codes).toHaveLength(8);
    return a;
  }
  beforeAll(async () => {
    db = new pg.Pool({ connectionString: url });
    await migrate(db);
    cvDirectory = await mkdtemp(join(tmpdir(), 'jobradius-market-'));
    app = createApp({ pool: db, cvDirectory });
    c = await register('candidate', 'candidate');
    e = await register('employer', 'employer');
    root = await admin('root');
    dn = await admin('dn', 'DN');
    hn = await admin('hn', 'HN');
    city = (await get(c, '/catalogs')).cities.find((x) => x.code === 'DN').id;
  });
  afterAll(async () => {
    await db.query(
      'DELETE FROM phone_challenges WHERE user_id IN (SELECT id FROM users WHERE email LIKE $1)',
      [run + '%'],
    );
    await db.end();
    if (cvDirectory) await rm(cvDirectory, { recursive: true, force: true });
  });
  it('binds OTP to candidate and number, limits retries, expires and consumes it once', async () => {
    const user = await register('candidate', 'sms', createApp({ pool: db, cvDirectory }));
    const phone = '0981123456',
      send = '/me/phone/request',
      verify = '/me/phone/verify';
    const challenge = async () => (await write(user, send, { phone })).body.data.demoCode;
    const age = () =>
      db.query(
        "UPDATE phone_challenges SET created_at=now()-interval '6 minutes' WHERE user_id=$1",
        [user.uid],
      );
    expect((await write(e, send, { phone })).status).toBe(403);
    expect((await write(user, send, { phone: '123' })).status).toBe(422);
    const code = await challenge();
    expect(code).toMatch(/^\d{6}$/);
    expect((await write(user, send, { phone })).status).toBe(429);
    expect((await write(c, verify, { phone, code })).status).toBe(422);
    expect((await write(user, verify, { phone: '0981123457', code })).status).toBe(422);
    for (let i = 0; i < 4; i++)
      expect((await write(user, verify, { phone, code: '000000' })).status).toBe(422);
    expect((await write(user, verify, { phone, code })).status).toBe(422);
    await age();
    const expired = await challenge();
    await age();
    expect((await write(user, verify, { phone, code: expired })).status).toBe(422);
    expect((await get(user, '/me/profile')).verifiedPhone).toBe('');
    const current = await challenge();
    const submit = () => write(user, verify, { phone: '+84 981 123 456', code: current });
    expect((await Promise.all([submit(), submit()])).map((r) => r.status).sort()).toEqual([
      200, 422,
    ]);
    expect((await get(user, '/me/profile')).verifiedPhone).toBe(phone);
    expect((await write(user, '/payment-orders', {})).status).toBe(403);
  });
  it('never exposes a gateway OTP, rejects failed delivery and separates demo verification', async () => {
    const user = await register('candidate', 'gateway', createApp({ pool: db, cvDirectory }));
    const phone = '0981123459';
    const requestCode = () => write(user, '/me/phone/request', { phone });
    const confirm = (code) => write(user, '/me/phone/verify', { phone, code });
    const advance = () =>
      db.query(
        "UPDATE phone_challenges SET created_at=now()-interval '16 minutes' WHERE user_id=$1",
        [user.uid],
      );
    await verifyNumber(user, phone);
    await advance();
    const gateway = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 202 }));
    try {
      vi.stubGlobal('fetch', gateway);
      vi.stubEnv('SMS_GATEWAY_URL', 'https://sms.invalid/send');
      expect((await get(user, '/me/profile')).verifiedPhone).toBe('');
      expect((await requestCode()).status).toBe(503);
      vi.stubEnv('SMS_GATEWAY_TOKEN', 'test-only');
      const payload = (i) => JSON.parse(gateway.mock.calls[i][1].body);
      const code = (i) => payload(i).message.match(/\d{6}/)[0];
      expect((await requestCode()).status).toBe(503);
      expect((await confirm(code(0))).status).toBe(422);
      await advance();
      const delivered = await requestCode();
      expect(delivered.status).toBe(200);
      expect(delivered.body.data).not.toHaveProperty('demoCode');
      expect(payload(1).to).toBe('+84981123459');
      expect((await confirm(code(1))).status).toBe(200);
      expect((await get(user, '/me/profile')).verifiedPhone).toBe(phone);
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
    expect((await get(user, '/me/profile')).verifiedPhone).toBe('');
  });
  it('requires MFA on every login, denies stale sessions and replay, rotates on recovery', async () => {
    const member = await admin('mfatest', 'DN');
    const agent = request.agent(app);
    const login = async () =>
      expect(
        (await write(agent, '/auth/login', { email: member.email, password })).body.data
          .mfaRequired,
      ).toBe(true);
    await login();
    expect(await get(agent, '/auth/me')).toBeNull();
    expect(await get(agent, '/auth/admin-mfa')).toMatchObject({ setup: false });
    expect((await agent.get(prefix + '/admin/assignments')).status).toBe(401);
    const verify = (code) => write(agent, '/auth/admin-mfa', { code });
    expect((await verify(member.code)).status).toBe(422);
    const otp = new TOTP({ secret: member.secret });
    expect((await verify(otp.generate({ timestamp: Date.now() + 30000 }))).status).toBe(200);
    await login();
    expect((await verify(member.codes[0])).body.data.setupRequired).toBe(true);
    expect((await agent.get(prefix + '/admin/overview')).status).toBe(401);
    const reset = await get(agent, '/auth/admin-mfa');
    expect(reset.secret).not.toBe(member.secret);
    expect((await verify(new TOTP({ secret: reset.secret }).generate())).status).toBe(200);
    expect((await member.get(prefix + '/admin/overview')).status).toBe(401);
    await login();
    expect((await verify(member.codes[0])).status).toBe(422);
  });
  it('requires mailbox proof, another root and new TOTP before restoring a lost device', async () => {
    const user = await admin('lost');
    const agent = request.agent(app);
    const login = async () =>
      expect(
        (await write(agent, '/auth/login', { email: user.email, password })).body.data.mfaRequired,
      ).toBe(true);
    const send = () => write(agent, '/auth/admin-recovery/send');
    const confirm = (code) => write(agent, '/auth/admin-recovery/confirm', { code });
    expect((await send()).status).toBe(401);
    await login();
    const first = (await send()).body.data.demoCode;
    expect(first).toMatch(/^\d{8}$/);
    expect((await send()).status).toBe(429);
    expect((await confirm('00000000')).status).toBe(422);
    expect((await confirm(first)).body.data.pending).toBe(true);
    expect((await confirm(first)).status).toBe(422);
    const review = '/admin/recoveries';
    expect((await dn.get(prefix + review)).status).toBe(403);
    const item = (await get(root, review)).find((r) => r.user_id === user.uid);
    const path = review + '/' + item.id;
    expect(item.challenge).toBeUndefined();
    const decision = { decision: 'approve', method: 'known_channel', code: root.code };
    expect((await write(user, path, decision, 'patch')).status).toBe(403);
    expect((await write(root, path, { ...decision, method: 'unconfirmed' }, 'patch')).status).toBe(
      422,
    );
    expect((await write(root, path, decision, 'patch')).status).toBe(422);
    decision.code = new TOTP({ secret: root.secret }).generate({ timestamp: Date.now() + 30000 });
    expect((await write(root, path, decision, 'patch')).status).toBe(200);
    expect((await write(root, path, decision, 'patch')).status).toBe(409);
    expect((await user.get(prefix + '/admin/overview')).status).toBe(401);
    expect((await send()).status).toBe(401);
    await login();
    expect((await write(agent, '/auth/admin-mfa', { code: user.codes[0] })).status).toBe(403);
    const next = (await send()).body.data.demoCode;
    expect((await confirm(next)).body.data.setupRequired).toBe(true);
    expect((await agent.get(prefix + '/admin/users')).status).toBe(401);
    const { secret } = await get(agent, '/auth/admin-mfa');
    expect(secret).not.toBe(user.secret);
    const completed = await write(agent, '/auth/admin-mfa', {
      code: new TOTP({ secret }).generate(),
    });
    expect(completed.body.data.recoveryCodes).toHaveLength(8);
    expect((await agent.get(prefix + '/admin/users')).status).toBe(200);
    expect((await get(root, review)).some((v) => v.id === item.id)).toBe(false);
  });
  it('schedules non-overlapping shifts and fairly dispatches with capacity, backup and handovers', async () => {
    const area = run.slice(0, 8);
    const cityId = (
      await db.query('INSERT INTO cities(code,name_vi,name_en) VALUES($1,$1,$1) RETURNING id', [
        area,
      ])
    ).rows[0].id;
    const team = await Promise.all(['one', 'two', 'standby'].map((k) => admin('shift' + k, area)));
    const ids = team.map((p) => p.uid);
    await db.query(
      "UPDATE admin_assignments SET duty='moderation',backup=user_id=$2 WHERE user_id=ANY($1::uuid[])",
      [ids, ids[2]],
    );
    const route = '/admin/shifts';
    const book = (who, agent = root, extra = {}) =>
      write(agent, route, {
        userId: who.uid,
        start: new Date(Date.now() - 60000).toISOString(),
        end: new Date(Date.now() + 3600000).toISOString(),
        capacity: 2,
        ...extra,
      });
    expect((await book(team[0], dn)).status).toBe(403);
    const orders = [];
    try {
      for (const person of team) {
        const r = await book(person, root, { weeks: 2 });
        expect(r.status).toBe(201);
        orders.push(...r.body.data);
      }
      expect((await book(team[1])).status).toBe(409);
      expect(await get(team[0], route)).toHaveLength(2);
      const cases = (
        await db.query(
          `INSERT INTO moderation_cases(kind,target_id,city_id)
        SELECT CASE WHEN i=1 THEN 'certificate' ELSE 'job' END,gen_random_uuid(),$1 FROM generate_series(1,6) i RETURNING id,kind`,
          [cityId],
        )
      ).rows;
      await Promise.all([dispatch(db), dispatch(db)]);
      const loads = async () =>
        Promise.all(team.map(async (a) => (await get(a, '/admin/moderation-cases?mine=1')).length));
      expect(await loads()).toEqual([2, 2, 1]);
      expect(
        (await db.query('SELECT assigned_to FROM moderation_cases WHERE id=$1', [cases[0].id]))
          .rows[0].assigned_to,
      ).toBeNull();
      expect((await write(root, route + '/' + orders[0], {}, 'delete')).status).toBe(200);
      await dispatch(db);
      expect(await loads()).toEqual([0, 2, 2]);
      await db.query("UPDATE admin_shifts SET ends_at=now()-interval '2 seconds' WHERE id=$1", [
        orders[2],
      ]);
      await dispatch(db);
      expect(await loads()).toEqual([0, 0, 2]);
      expect(
        (
          await db.query(
            "SELECT count(*)::int n FROM moderation_events WHERE action='handover' AND case_id=ANY($1::uuid[])",
            [cases.map((v) => v.id)],
          )
        ).rows[0].n,
      ).toBe(4);
    } finally {
      await db.query('UPDATE admin_shifts SET cancelled_at=now() WHERE user_id=ANY($1::uuid[])', [
        ids,
      ]);
      await db.query(
        "UPDATE moderation_cases SET decision='dismiss',assigned_to=NULL WHERE city_id=$1",
        [cityId],
      );
    }
  });
  it('limits staff coverage and appointments to the current administrative scope', async () => {
    const area = await admin('regional');
    await db.query(
      "UPDATE admin_assignments SET level='region',region='central' WHERE user_id=$1",
      [area.uid],
    );
    const overview = '/admin/overview';
    const all = (await get(root, overview)).coverage;
    expect(all.filter((v) => v.region)).toHaveLength(34);
    expect((await get(dn, overview)).coverage).toBeUndefined();
    const region = (await get(area, overview)).coverage;
    expect(region.length).toBeGreaterThan(0);
    expect(region.every((v) => v.region === 'central')).toBe(true);
    const place = region.find((v) => v.id === city);
    expect(place.local).toBeGreaterThan(0);
    const route = '/admin/assignments';
    const body = {
      email: run + 'newadmin@test.local',
      name: 'New admin',
      duty: 'moderation',
      level: 'city',
      cityId: city,
    };
    expect((await write(dn, route, body)).status).toBe(403);
    expect(
      (await write(area, route, { ...body, cityId: all.find((v) => v.region === 'north').id }))
        .status,
    ).toBe(403);
    const created = await write(area, route, body);
    expect(created.status).toBe(201);
    expect((await get(area, overview)).coverage.find((v) => v.id === city).local).toBe(place.local);
    const person = request.agent(app);
    const token = new URL(created.body.data.demoLink).hash.slice(1);
    const activate = () => write(person, '/auth/admin-activate', { token, password });
    expect((await activate()).status).toBe(200);
    expect((await activate()).status).toBe(422);
    expect(
      (await write(person, '/auth/login', { email: body.email, password })).body.data.mfaRequired,
    ).toBe(true);
    const setup = await get(person, '/auth/admin-mfa');
    expect(
      (
        await write(person, '/auth/admin-mfa', {
          code: new TOTP({ secret: setup.secret }).generate(),
        })
      ).status,
    ).toBe(200);
    expect((await person.get(prefix + '/admin/revenue')).status).toBe(403);
    expect((await write(person, route, body)).status).toBe(403);
    const assign = route + '/' + created.body.data.id;
    expect((await write(area, assign, { duty: 'finance', backup: false }, 'patch')).status).toBe(
      403,
    );
    expect(
      (await write(area, assign, { duty: 'verification', backup: true }, 'patch')).status,
    ).toBe(200);
    expect((await person.get(prefix + '/admin/overview')).status).toBe(401);
    expect((await get(area, overview)).coverage.find((v) => v.id === city).local).toBe(
      place.local + 1,
    );
    expect((await write(area, route + '/' + created.body.data.id, {}, 'delete')).status).toBe(200);
    expect((await get(area, overview)).coverage.find((v) => v.id === city).local).toBe(place.local);
  });
  it('city-scoped review and verified employer access', async () => {
    expect(
      (
        await write(e, '/employer/company', {
          name: 'Demo ' + run,
          description: 'Demo',
          phone: '0900000000',
          website: '',
          contactEmail: 'contact@test.local',
        })
      ).status,
    ).toBe(201);
    const ticket = (
      await write(e, '/employer/verification', { cityId: city, registration: 'DEMO-00001' })
    ).body.data;
    expect((await dn.get(prefix + '/admin/overview')).status).toBe(200);
    expect((await hn.get(prefix + '/admin/users')).status).toBe(403);
    const path = '/admin/moderation-cases/' + ticket.id;
    expect(await get(hn, '/admin/moderation-cases?caseId=' + ticket.id)).toEqual([]);
    expect(await get(dn, '/admin/moderation-cases?caseId=' + ticket.id)).toEqual([
      expect.objectContaining({ id: ticket.id }),
    ]);
    const mod = await admin('moderator', 'DN');
    await db.query("UPDATE admin_assignments SET duty='moderation' WHERE user_id=$1", [mod.uid]);
    expect((await get(mod, '/admin/moderation-cases')).some((v) => v.id === ticket.id)).toBe(false);
    expect(
      (await write(mod, path, { action: 'approve', note: 'wrong department' }, 'patch')).status,
    ).toBe(403);
    expect((await write(hn, path, { action: 'approve', note: 'Test' }, 'patch')).status).toBe(403);
    expect((await write(dn, path, { action: 'approve', note: 'Test' }, 'patch')).status).toBe(200);
    expect((await write(dn, path, { action: 'approve', note: 'Test' }, 'patch')).status).toBe(409);
    expect((await e.get(prefix + '/employer/talents')).status).toBe(200);
  });
  it('finds related public skills for a role before pagination and respects privacy', async ({
    onTestFinished,
  }) => {
    const category = randomUUID();
    const ids = [];
    onTestFinished(async () => {
      await db.query("UPDATE talent_listings SET status='paused' WHERE user_id=ANY($1::uuid[])", [
        ids,
      ]);
    });
    const add = async (skills, status = 'active') => {
      const {
        rows: [user],
      } = await db.query(
        `INSERT INTO users(email,name,role,password_hash,verified_at)
        SELECT $1,'Test','candidate',password_hash,now() FROM users WHERE id=$2 RETURNING id`,
        [run + 'talent' + ids.length + '@test.local', c.uid],
      );
      ids.push(user.id);
      await db.query(
        'INSERT INTO candidate_profiles(user_id,skills,preferences) VALUES($1,$2,$3)',
        [user.id, skills, { fields: [category], cities: [city], years: 2 }],
      );
      const {
        rows: [card],
      } = await db.query(
        `INSERT INTO talent_listings(user_id,city_id,status,expires_at) VALUES($1,$2,$3,now()+interval '1 day') RETURNING id`,
        [user.id, city, status],
      );
      return card.id;
    };
    const exact = await add(['Front-end']);
    const html = await add(['HTML']);
    const css = await add(['CSS3']);
    const react = await add(['React.js', 'Giao tiếp', 'HTML5']);
    await add([
      'Java',
      'XHTML',
      'Frontend@example.org',
      'HTTPS://test.dev/react',
      'CSS 0901234567',
    ]);
    await add(['Frontend'], 'paused');
    await add(['HTML'], 'hidden');
    await add(['React']);
    await db.query(
      'INSERT INTO blocked_companies(user_id,company_id) SELECT $1,id FROM companies WHERE owner_id=$2',
      [ids.at(-1), e.uid],
    );
    const find = async (params = {}) => {
      const response = await e
        .get(prefix + '/employer/talents')
        .query({ category, cityId: city, q: ' fRoNtEnD ', ...params });
      expect(response.status).toBe(200);
      return response.body.data;
    };
    const rows = await find();
    expect(rows.map((row) => row.id).sort()).toEqual([exact, html, css, react].sort());
    expect(rows[0]).toMatchObject({ id: exact, relatedSkills: null });
    expect(rows.find((row) => row.id === react).relatedSkills).toEqual(['React.js', 'HTML5']);
    expect((await find({ pageSize: 1, page: 2 }))[0].id).toBe(rows[1].id);
    expect((await find({ q: 'HTML' })).map((row) => row.id).sort()).toEqual([html, react].sort());
    expect((await find({ q: 'giao tiep' })).map((row) => row.id)).toEqual([react]);
    expect(await find({ q: 'example.org' })).toEqual([]);
    expect(await find({ q: 'Senior Frontend' })).toEqual([]);
    expect(await find({ years: 3 })).toEqual([]);
    expect(await find({ cityId: randomUUID() })).toEqual([]);
  });
  it('publishes only current company images and hides recruiter identity on removal', async () => {
    const company = await get(e, '/employer/company');
    const profile = '/companies/' + company.id;
    const path = '/employer/company/images/';
    const publicUrl = '/company-images/';
    const png = await sharp({
      create: { width: 650, height: 450, channels: 3, background: '#087e79' },
    })
      .png()
      .toBuffer();
    const put = async (agent, kind, bytes = png) => {
      const { token } = await get(agent, '/auth/csrf');
      return agent
        .put(prefix + path + kind)
        .set('X-CSRF-Token', token)
        .attach('file', bytes, 'image.png');
    };
    expect((await put(c, 'logo')).status).toBe(403);
    expect((await put(e, 'invalid')).status).toBe(422);
    expect((await put(e, 'logo', Buffer.from('not a picture'))).status).toBe(422);
    expect(await get(c, profile)).not.toHaveProperty('recruiterName');
    for (const kind of ['logo', 'cover', 'recruiter']) {
      const uploaded = await put(e, kind);
      expect(uploaded.status).toBe(200);
      const { version } = uploaded.body.data;
      expect((await get(c, profile)).images[kind]).toBe(version);
      const file = await request(app).get(prefix + publicUrl + version);
      expect(await sharp(file.body).metadata()).toMatchObject({
        format: 'jpeg',
        width: kind === 'cover' ? 1440 : 420,
        height: kind === 'cover' ? 360 : 420,
      });
    }
    const current = await get(c, profile);
    expect(current.recruiterName).toBeTruthy();
    const old = current.images.recruiter;
    const replaced = await put(e, 'recruiter');
    expect(replaced.body.data.version).not.toBe(old);
    expect((await c.get(prefix + publicUrl + old)).status).toBe(404);
    expect((await write(e, path + 'recruiter', {}, 'delete')).status).toBe(200);
    expect((await c.get(prefix + publicUrl + replaced.body.data.version)).status).toBe(404);
    expect(await get(c, profile)).not.toHaveProperty('recruiterName');
    expect((await get(e, '/employer/company')).images.logo).toBe(current.images.logo);
  });
  it('CV generation, safe import, anonymized listing, expiry controls', async () => {
    await write(
      c,
      '/me/profile',
      {
        history: [
          {
            kind: 'education',
            title: 'Nông học',
            organization: 'Trường minh họa',
            period: '2023',
            description: '',
          },
        ],
        skills: ['Làm vườn'],
        phone: '0901234567',
        experience: 'Chăm sóc cây cảnh',
        objective: 'Chăm sóc cây xanh đô thị',
        activities: 'Trồng cây cùng sinh viên',
        projects: 'Vườn hoa trường học',
        languages: 'Tiếng Anh B2',
        credentials: 'Tin học',
        achievements: 'Giải sáng tạo',
        headline: 'Kỹ thuật viên',
        location: 'Đà Nẵng',
        portfolio: 'https://example.org',
      },
      'patch',
    );
    cv = (await write(c, '/me/profile/export', { template: 'student' })).body.data;
    expect(cv.id).toBeTruthy();
    expect((await write(c, '/me/profile/export', { template: 'student' })).body.data.id).toBe(
      cv.id,
    );
    const bytes = (await c.get(prefix + '/me/cvs/' + cv.id + '/download')).body;
    const { token } = await get(c, '/auth/csrf');
    const imported = await c
      .post(prefix + '/me/profile/import')
      .set('X-CSRF-Token', token)
      .attach('file', bytes, 'CV.pdf');
    expect(imported.status).toBe(200);
    expect(imported.body.data.preview).toContain('Nông học');
    expect(imported.body.data.fields.skills).toContain('Làm vườn');
    expect(imported.body.data.fields).toMatchObject({
      objective: 'Chăm sóc cây xanh đô thị',
      activities: 'Trồng cây cùng sinh viên',
      projects: 'Vườn hoa trường học',
      languages: 'Tiếng Anh B2',
      credentials: 'Tin học',
      achievements: 'Giải sáng tạo',
      headline: 'Kỹ thuật viên',
      location: 'Đà Nẵng',
      portfolio: 'https://example.org',
    });
    listing = (
      await write(
        c,
        '/me/talent-listing',
        {
          preferences: { cities: [city], types: ['full_time'], years: 3 },
          recommendations: true,
          status: 'active',
        },
        'put',
      )
    ).body.data;
    const card = (await get(e, '/employer/talents?q=lam%20vuon&cityId=' + city)).find(
      (x) => x.id === listing.id,
    );
    expect(card).toBeDefined();
    expect(JSON.stringify(card)).not.toContain(c.uid);
    expect(card).not.toHaveProperty('phone');
  });
  it('server pricing, failed and repeated payment, matching, invitation, acceptance', async () => {
    const body = {
      title: 'Tưới nước cho cây',
      description: 'Chăm sóc cây cảnh',
      requirements: 'Tưới cây',
      categoryId: (await get(c, '/catalogs')).categories[0].id,
      employmentType: 'full_time',
      workMode: 'remote',
      deadline: '2099-12-31',
    };
    expect((await write(e, '/employer/jobs', { ...body, status: 'published' })).status).toBe(409);
    job = (await write(e, '/employer/jobs', body)).body.data;
    const cart = { jobId: job.id, plan: 'standard' };
    expect((await write(e, '/payment-orders', { ...cart, price: 1 })).status).toBe(422);
    const failed = (await write(e, '/payment-orders', cart)).body.data;
    await write(e, '/payment-orders/' + failed.id + '/simulate', { paid: false });
    expect((await get(e, '/employer/jobs/' + job.id)).status).toBe('draft');
    order = (await write(e, '/payment-orders', cart)).body.data;
    for (let i = 0; i < 2; i++)
      expect(
        (await write(e, '/payment-orders/' + order.id + '/simulate', { paid: true })).body.data
          .status,
      ).toBe('paid');
    expect(
      (await db.query('SELECT * FROM payment_transactions WHERE order_id=$1', [order.id])).rowCount,
    ).toBe(1);
    if (process.env.TEST_E5) await loadEncoder();
    await match(db, 'job', job.id);
    const result = (await get(e, '/employer/jobs/' + job.id + '/matches')).find(
      (x) => x.id === listing.id,
    );
    const filtered = await get(
      e,
      '/employer/jobs/' + job.id + '/matches?q=tuoi%20cay&listingId=' + listing.id,
    );
    expect(filtered[0]).toMatchObject({
      id: listing.id,
      relatedSkills: ['Làm vườn'],
      match: result.match,
    });
    if (process.env.TEST_E5) expect(result.match.engine).toBe('e5');
    expect(result.match.score).toBeGreaterThanOrEqual(85);
    // The daily cap means the test listing may be in a digest. Follow a real individual alert.
    const notice = (await get(e, '/me/notifications')).find(
      (n) => n.kind === 'talent_match' && n.ref === job.id,
    );
    expect(notice.listing_id).toBeTruthy();
    const matches = '/employer/jobs/' + job.id + '/matches?listingId=' + notice.listing_id;
    expect((await get(e, matches))[0].id).toBe(notice.listing_id);
    expect((await get(c, '/me/recommendations/jobs')).some((j) => j.id === job.id)).toBeTruthy();
    invitation = (await write(e, '/employer/invitations', { listingId: listing.id, jobId: job.id }))
      .body.data;
    expect(invitation.id).toBeTruthy();
    const uploadToken = (await get(c, '/auth/csrf')).token;
    const wrong = await c
      .post(prefix + '/me/cvs')
      .set('X-CSRF-Token', uploadToken)
      .attach(
        'file',
        await renderPdf({
          title: 'Other Candidate',
          contact: 'other@example.org',
          template: 'basic',
          sections: [],
        }),
        'not-mine.pdf',
      );
    expect(wrong.status).toBe(201);
    const wrongId = wrong.body.data.id;
    const invalid = await write(
      c,
      '/me/invitations/' + invitation.id,
      {
        action: 'accept',
        cvId: wrongId,
        reviewedCvId: wrongId,
        profileRevision: (await get(c, '/me/profile')).profileRevision,
      },
      'patch',
    );
    expect(invalid.body.error.code).toBe('CV_IDENTITY_MISMATCH');
    expect(
      (await db.query('SELECT status FROM invitations WHERE id=$1', [invitation.id])).rows[0]
        .status,
    ).toBe('pending');
    const reply = () => write(c, '/me/invitations/' + invitation.id, { action: 'accept' }, 'patch');
    expect((await reply()).body.error.code).toBe('PHONE_UNVERIFIED');
    expect(
      (await db.query('SELECT status FROM invitations WHERE id=$1', [invitation.id])).rows[0]
        .status,
    ).toBe('pending');
    await verifyNumber(c, '0901234567');
    const response = await reply();
    expect(response.status).toBe(201);
    expect((await reply()).status).toBe(409);
    const alerts = (await get(e, '/me/notifications')).filter((n) =>
      ['accepted', 'application_received', 'invitation_applied'].includes(n.kind),
    );
    expect(alerts).toEqual([
      expect.objectContaining({
        kind: 'invitation_applied',
        ref: response.body.data.id,
        candidate_name: 'Test candidate',
        job_title: job.title,
      }),
    ]);
    expect(
      (await e.get(prefix + '/employer/applications/' + response.body.data.id + '/cv')).status,
    ).toBe(200);
  }, 60000);
  it('revisits the current market, rotates alerts and remembers dismissed jobs per user', async () => {
    const a = await register('candidate', 'repeat');
    const list = '/me/recommendations/jobs',
      refresh = '/me/recommendations/refresh',
      dismiss = list + '/' + job.id + '/dismiss';
    expect((await write(a, refresh)).status).toBe(422);
    await write(a, '/me/profile', { skills: ['Làm vườn'], phone: '0901234567' }, 'patch');
    expect(
      (
        await write(
          a,
          '/me/talent-listing',
          {
            recommendations: true,
            matchFrequency: 'frequent',
            preferences: { cities: [city], types: ['full_time'], years: 3 },
          },
          'put',
        )
      ).status,
    ).toBe(200);
    expect((await write(a, refresh)).status).toBe(202);
    expect((await a.get(prefix + list)).body.meta).toMatchObject({
      pending: true,
      requested: true,
    });
    expect((await write(a, '/me/recommendations/demo')).status).toBe(404);
    const scan = async () => {
      await match(db, 'profile', a.uid);
      await db.query("DELETE FROM background_tasks WHERE kind='profile' AND ref=$1", [a.uid]);
    };
    await scan();
    expect((await get(a, '/me/notifications')).filter((n) => n.kind === 'job_match')).toHaveLength(
      1,
    );
    const jobs = await a.get(prefix + list);
    expect(jobs.body.meta).toMatchObject({ enabled: true, frequency: 'frequent', pending: false });
    expect(jobs.body.data.some((x) => x.id === job.id)).toBe(true);
    const alerts = async () =>
      (await get(a, '/me/notifications')).filter((n) => n.kind === 'job_match' && n.ref === job.id);
    // Prior test runs may have left other active jobs. Explicitly test this posting too.
    await match(db, 'job', job.id);
    expect(await alerts()).toHaveLength(1);
    await scan();
    expect(await alerts()).toHaveLength(1);
    await db.query(
      "UPDATE recommendation_runs SET next_scan_at=now()-interval '1 minute' WHERE user_id=$1",
      [a.uid],
    );
    await queueDue(db);
    await queueDue(db);
    expect(
      (await db.query("SELECT 1 FROM background_tasks WHERE kind='profile' AND ref=$1", [a.uid]))
        .rowCount,
    ).toBe(1);
    await db.query(
      "UPDATE notifications SET created_at=now()-interval '2 days' WHERE user_id=$1 AND ref=$2",
      [a.uid, job.id],
    );
    expect((await write(a, dismiss, {}, 'put')).status).toBe(200);
    await scan();
    await match(db, 'job', job.id);
    expect((await get(a, list)).some((x) => x.id === job.id)).toBe(false);
    expect(await alerts()).toHaveLength(0);
    expect((await write(a, dismiss, {}, 'delete')).status).toBe(200);
    expect((await get(a, list)).some((x) => x.id === job.id)).toBe(true);
    expect((await get(c, list)).some((x) => x.id === job.id)).toBe(false);
    // Private history may suggest a job but cannot make a public candidate look qualified.
    await write(
      a,
      '/me/profile',
      {
        skills: ['Java'],
        bio: 'Tôi làm vườn tại cơ sở bí mật',
        history: [
          {
            kind: 'experience',
            title: 'Tưới cây',
            period: '2020',
            description: '',
            organization: 'Cơ sở riêng',
          },
        ],
      },
      'patch',
    );
    expect(
      (
        await write(
          a,
          '/me/talent-listing',
          { recommendations: true, useProfileMatch: true, status: 'active' },
          'put',
        )
      ).status,
    ).toBe(200);
    await scan();
    const right = await db.query(
      'SELECT details,public_details FROM match_results WHERE user_id=$1 AND job_id=$2',
      [a.uid, job.id],
    );
    expect(right.rows[0].details.sources).toContain('experience');
    expect(JSON.stringify(right.rows[0].details)).not.toContain('bí mật');
    expect(right.rows[0].public_details).toBeNull();
    // A default CV alone can drive recommendations without copying it into the form.
    await write(a, '/me/talent-listing', { status: 'paused' }, 'put');
    await write(a, '/me/profile', { skills: ['SQL'], bio: 'Kế toán', history: [] }, 'patch');
    const bytes = (await c.get(prefix + '/me/cvs/' + cv.id + '/download')).body;
    const authToken = (await get(a, '/auth/csrf')).token;
    const upload = await a
      .post(prefix + '/me/cvs?use=1')
      .set('X-CSRF-Token', authToken)
      .attach('file', bytes, 'personal.pdf');
    expect(upload.status).toBe(201);
    expect((await write(a, refresh)).status).toBe(202);
    await match(db, 'profile', a.uid, cvDirectory);
    const rec = await a.get(prefix + list);
    expect(rec.body.meta.inputs.sources).toContain('cvSkills');
    expect(rec.body.meta.inputs.sources).not.toContain('bio');
    expect(rec.body.data.find((x) => x.id === job.id)?.match.sources).toContain('cvSkills');
    expect(rec.body.meta.inputs.sources).not.toContain('skills');
    expect((await get(a, '/me/profile')).skills).toEqual(['SQL']);
    await write(a, '/me/cvs/' + upload.body.data.id + '/archive', { archived: true }, 'patch');
    await match(db, 'profile', a.uid, cvDirectory);
    expect(await get(a, list)).toEqual([]);
    await write(a, '/me/talent-listing', { recommendations: false }, 'put');
    expect(await alerts()).toHaveLength(0);
  }, 60000);
  it('keeps a single active source, protects photos and exports owned documents', async () => {
    const a = await register('candidate', 'file-only');
    const token = (await get(a, '/auth/csrf')).token;
    const png = await sharp({
      create: { width: 520, height: 320, channels: 3, background: '#087E79' },
    })
      .png()
      .toBuffer();
    const photo = '/me/profile/photo';
    const put = (bytes) =>
      a
        .put(prefix + photo)
        .set('X-CSRF-Token', token)
        .attach('file', bytes, 'photo.png');
    expect((await put(Buffer.from('not an image'))).status).toBe(422);
    expect((await put(png)).body.data.photoVersion).toBeTruthy();
    const portrait = await a.get(prefix + photo);
    expect(await sharp(portrait.body).metadata()).toMatchObject({
      width: 420,
      height: 420,
      format: 'jpeg',
    });
    expect((await c.get(prefix + photo)).status).toBe(404);
    expect((await write(a, '/me/profile/source', { cvId: cv.id }, 'put')).status).toBe(404);
    const uploaded = await a
      .post(prefix + '/me/cvs?use=1')
      .set('X-CSRF-Token', token)
      .attach('file', png, 'scan.png');
    expect(uploaded.status).toBe(201);
    const id = uploaded.body.data.id;
    expect(uploaded.body.data.originalName).toBe('scan.pdf');
    expect((await get(a, '/me/profile')).activeCvId).toBe(id);
    const path = '/me/resume/download?format=';
    expect((await a.get(prefix + path + 'txt&cvId=' + cv.id)).status).toBe(404);
    expect((await a.get(prefix + path + 'txt&cvId=' + id)).body.error.code).toBe('NO_TEXT');
    expect((await a.get(prefix + '/me/cvs/' + id + '/download')).body.toString('ascii', 0, 4)).toBe(
      '%PDF',
    );
    const apply = (expectedSource) =>
      write(a, '/jobs/' + job.id + '/applications', { expectedSource, reviewedCvId: id });
    expect((await apply(null)).body.error.code).toBe('SOURCE_CHANGED');
    expect((await apply(id)).body.error.code).toBe('NO_TEXT');
    expect(
      (
        await write(
          a,
          '/me/profile',
          { phone: '0901234567', skills: ['SQL'], template: 'professional' },
          'patch',
        )
      ).body.data.activeCvId,
    ).toBeNull();
    expect((await write(a, photo, {}, 'delete')).status).toBe(200);
    expect((await a.get(prefix + photo)).status).toBe(404);
    expect((await c.get(prefix + path + 'txt&cvId=' + cv.id)).text).toContain('Nông học');
    expect((await c.get(prefix + path + 'pdf')).body.toString('ascii', 0, 4)).toBe('%PDF');
    const doc = await c
      .get(prefix + path + 'docx&cvId=' + cv.id)
      .buffer(true)
      .parse((res, cb) => {
        const chunks = [];
        res.on('data', (b) => chunks.push(b));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(doc.body.toString('ascii', 0, 2)).toBe('PK');
  }, 30000);
  it('shares one selected file and answers, records first access and confirms employment', async () => {
    const a = await register('candidate', 'wizard');
    const token = (await get(a, '/auth/csrf')).token;
    const bytes = (await c.get(prefix + '/me/cvs/' + cv.id + '/download')).body;
    const ours = await renderPdf({
      title: 'Test wizard',
      contact: run + 'wizard@test.local | 0901234567',
      template: 'professional',
      sections: [['Kỹ năng', 'SQL, Excel']],
    });
    const upload = (name, use = false) =>
      a
        .post(prefix + '/me/cvs' + (use ? '?use=1' : ''))
        .set('X-CSRF-Token', token)
        .attach('file', use ? bytes : ours, name + '.pdf');
    const saved = (await upload('default', true)).body.data;
    const alternate = (await upload('alternate')).body.data;
    const receipt = await a
      .post(prefix + '/me/certificates')
      .set('X-CSRF-Token', token)
      .field('name', 'Bằng nghề')
      .field('issued', '2021-01-01')
      .field('expires', '2099-01-01')
      .field('issuer', 'Test')
      .field('serial', 'EXAMPLE')
      .field('cityId', city)
      .attach('file', bytes, 'proof.pdf');
    expect(receipt.body.data?.status).toBe('pending');
    const key = (
      await db.query("SELECT id FROM moderation_cases WHERE kind='certificate' AND target_id=$1", [
        receipt.body.data.id,
      ])
    ).rows[0].id;
    const ticket = '/admin/moderation-cases/' + key;
    expect((await dn.get(prefix + ticket + '/evidence')).status).toBe(404);
    expect((await write(dn, ticket, { action: 'claim' }, 'patch')).status).toBe(200);
    expect((await hn.get(prefix + ticket + '/evidence')).status).toBe(404);
    expect((await dn.get(prefix + ticket + '/evidence')).body).toEqual(bytes);
    expect((await write(dn, ticket, { action: 'approve', note: 'OK' }, 'patch')).status).toBe(200);
    expect((await dn.get(prefix + ticket + '/evidence')).status).toBe(404);
    expect((await get(a, '/me/certificates'))[0].status).toBe('verified');
    const question = 'Bạn có thể làm ca sáng không?';
    await db.query('UPDATE jobs SET questions=$1 WHERE id=$2', [[question], job.id]);
    const route = '/jobs/' + job.id + '/applications';
    const data = {
      cvId: alternate.id,
      contact: { name: 'Test wizard', phone: '0901234567' },
      certificateIds: [receipt.body.data.id],
      responses: [{ question, answer: 'Có' }],
    };
    for (const responses of [[], [{ question: 'Câu cũ', answer: 'Có' }]])
      expect((await write(a, route, { ...data, responses })).body.error.code).toBe(
        'QUESTIONS_CHANGED',
      );
    expect(
      (await write(a, route, { ...data, cvId: null, profileRevision: 'f'.repeat(64) })).body.error
        .code,
    ).toBe('SOURCE_CHANGED');
    expect((await write(a, route, data)).body.error.code).toBe('CV_REVIEW_REQUIRED');
    expect((await write(a, route, { ...data, reviewedCvId: saved.id })).body.error.code).toBe(
      'CV_REVIEW_REQUIRED',
    );
    data.reviewedCvId = alternate.id;
    data.profileRevision = (await get(a, '/me/profile')).profileRevision;
    await write(a, '/me/profile', { phone: '0901234568' }, 'patch');
    expect((await write(a, route, data)).body.error.code).toBe('SOURCE_CHANGED');
    data.profileRevision = (await get(a, '/me/profile')).profileRevision;
    expect((await write(a, route, data)).body.error.code).toBe('CV_IDENTITY_MISMATCH');
    await write(a, '/me/profile', { phone: '0901234567' }, 'patch');
    data.profileRevision = (await get(a, '/me/profile')).profileRevision;
    expect(
      (await write(a, route, { ...data, cvId: saved.id, reviewedCvId: saved.id })).body.error.code,
    ).toBe('CV_IDENTITY_MISMATCH');
    expect(
      (await write(a, route, { ...data, contact: { ...data.contact, phone: '0912345678' } })).body
        .error.code,
    ).toBe('SOURCE_CHANGED');
    expect(
      (await write(a, route, { ...data, contact: { ...data.contact, name: 'Another person' } }))
        .body.error.code,
    ).toBe('SOURCE_CHANGED');
    expect((await write(a, route, data)).body.error.code).toBe('PHONE_UNVERIFIED');
    await verifyNumber(a, '0901234568');
    expect((await write(a, route, data)).body.error.code).toBe('PHONE_UNVERIFIED');
    await db.query(
      "UPDATE phone_challenges SET created_at=now()-interval '2 minutes' WHERE user_id=$1",
      [a.uid],
    );
    await verifyNumber(a, '0901234567');
    const res = await write(a, route, data);
    expect(res.status).toBe(201);
    expect((await get(a, '/me/profile')).activeCvId).toBe(saved.id);
    const id = res.body.data.id;
    const alerts = (await get(e, '/me/notifications')).filter((n) => n.ref === id);
    expect(alerts).toEqual([
      expect.objectContaining({
        kind: 'application_received',
        candidate_name: data.contact.name,
        job_title: res.body.data.jobSnapshot.title,
        read_at: null,
      }),
    ]);
    expect((await get(a, '/me/notifications')).some((n) => n.ref === id)).toBe(false);
    const path = '/employer/applications/' + id;
    const mine = '/me/applications/' + id;
    const confirm = () => write(a, mine + '/confirm', { expectedStatus: 'accepted' }, 'patch');
    expect((await confirm()).status).toBe(409);
    expect((await get(a, mine)).viewedAt).toBeNull();
    const received = await get(e, path);
    expect(received.cvId).toBe(alternate.id);
    expect(received.candidateSnapshot).toMatchObject({
      ...data.contact,
      responses: data.responses,
      source: 'upload',
    });
    await e.get(prefix + path + '/cv').set('X-CV-Preview', '1');
    expect((await get(a, mine)).downloadedAt).toBeNull();
    await get(e, path);
    for (let i = 0; i < 2; i++) expect((await e.get(prefix + path + '/cv')).status).toBe(200);
    const seen = await get(a, mine);
    expect(seen.viewedAt).toBeTruthy();
    expect(seen.downloadedAt).toBeTruthy();
    expect(seen.status).toBe('submitted');
    const kinds = (
      await db.query('SELECT kind FROM notifications WHERE user_id=$1 AND ref=$2', [a.uid, id])
    ).rows
      .map((x) => x.kind)
      .sort();
    expect(kinds).toEqual(['application_viewed', 'cv_downloaded']);
    for (const [expectedStatus, status] of [
      ['submitted', 'reviewing'],
      ['reviewing', 'interview_invited'],
      ['interview_invited', 'accepted'],
    ])
      expect(
        (
          await write(
            e,
            path + '/status',
            { expectedStatus, status, note: 'Private message' },
            'patch',
          )
        ).status,
      ).toBe(200);
    expect((await confirm()).body.data.status).toBe('hired');
    expect((await confirm()).status).toBe(409);
    expect((await get(e, path)).events.at(-1).toStatus).toBe('hired');
    const feed = (await get(a, '/me/notifications')).filter((n) => n.ref === id);
    expect(feed.map((n) => [n.kind, n.application_status])).toEqual([
      ['application', 'accepted'],
      ['application', 'interview_invited'],
      ['application', 'reviewing'],
      ['cv_downloaded', 'submitted'],
      ['application_viewed', 'submitted'],
    ]);
    for (const n of feed) {
      expect(n.company_name).toBe(received.jobSnapshot.company.name);
      expect(n.job_title).toBe(received.jobSnapshot.title);
      expect(n.candidate_name).toBeNull();
      expect(n).not.toHaveProperty('note');
    }
  }, 60000);
  it('holds risky drafts for review before charging', async () => {
    const draft = (await write(e, '/employer/jobs', { title: 'Nộp tiền giữ chỗ', cityId: city }))
      .body.data;
    expect(draft.hidden).toBe(true);
    const ticket = (
      await db.query('SELECT id FROM moderation_cases WHERE target_id=$1', [draft.id])
    ).rows[0];
    expect(
      (
        await write(
          dn,
          '/admin/moderation-cases/' + ticket.id,
          { action: 'restore', note: 'Reviewed' },
          'patch',
        )
      ).status,
    ).toBe(200);
    expect((await get(e, '/employer/jobs/' + draft.id)).hidden).toBe(false);
  });
  it('pauses instantly and aggregates reports and refunds', async () => {
    await write(c, '/me/talent-listing/status', { status: 'paused' }, 'patch');
    expect((await get(e, '/employer/talents')).some((x) => x.id === listing.id)).toBe(false);
    for (let i = 0; i < 2; i++) await write(c, '/jobs/' + job.id + '/reports', { reason: 'spam' });
    const cases = await db.query('SELECT * FROM moderation_cases WHERE target_id=$1', [job.id]);
    expect(cases.rowCount).toBe(1);
    await db.query("UPDATE moderation_cases SET created_at=now()-interval '50 hours' WHERE id=$1", [
      cases.rows[0].id,
    ]);
    await supervise(db);
    expect(
      (await write(dn, '/admin/moderation-cases/' + cases.rows[0].id, { action: 'claim' }, 'patch'))
        .status,
    ).toBe(403);
    const cashier = await admin('cashier');
    await db.query(
      "UPDATE admin_assignments SET level='national',duty='finance' WHERE user_id=$1",
      [cashier.uid],
    );
    expect(await get(cashier, '/admin/moderation-cases')).toEqual([]);
    expect((await cashier.get(prefix + '/admin/users')).status).toBe(403);
    expect((await cashier.get(prefix + '/admin/audit')).status).toBe(403);
    expect((await cashier.get(prefix + '/admin/revenue')).status).toBe(200);
    const proposal = await write(root, '/admin/refunds/' + order.id);
    expect(proposal.status).toBe(202);
    const path = '/admin/finance-reviews/' + proposal.body.data.id;
    expect((await write(root, path, { decision: 'approve' }, 'patch')).status).toBe(403);
    expect((await write(cashier, path, { decision: 'approve' }, 'patch')).status).toBe(403);
    const other = await admin('otherroot');
    expect((await write(other, path, { decision: 'approve' }, 'patch')).status).toBe(200);
    expect((await write(other, path, { decision: 'approve' }, 'patch')).status).toBe(409);
    expect((await write(root, '/admin/refunds/' + order.id)).status).toBe(409);
    const plan = run.slice(0, 12);
    const pricing = '/admin/pricing/' + plan;
    const price = async () =>
      (await db.query('SELECT price FROM pricing_plans WHERE code=$1', [plan])).rows[0].price;
    await db.query('INSERT INTO pricing_plans VALUES($1,5000,1)', [plan]);
    try {
      expect((await write(dn, pricing, { price: 7000 }, 'patch')).status).toBe(403);
      for (const decision of ['reject', 'approve']) {
        const proposed = await write(cashier, pricing, { price: 7000 }, 'patch');
        expect(proposed.status).toBe(202);
        expect(await price()).toBe(5000);
        const url = '/admin/finance-reviews/' + proposed.body.data.id;
        expect((await write(root, url, { decision }, 'patch')).status).toBe(200);
        expect(await price()).toBe(decision === 'approve' ? 7000 : 5000);
      }
    } finally {
      await db.query('DELETE FROM pricing_plans WHERE code=$1', [plan]);
    }
  });
  it('keeps the original reviewer out of appeals, even after promotion', async () => {
    const reviewer = await admin('appealreviewer', 'DN');
    const specialist = await admin('appealstaff');
    await db.query(
      "UPDATE admin_assignments SET level='national',duty='appeals' WHERE user_id=$1",
      [specialist.uid],
    );
    const ticket = (
      await db.query(
        "INSERT INTO moderation_cases(kind,target_id,city_id) VALUES('talent',$1,$2) RETURNING id",
        [listing.id, city],
      )
    ).rows[0];
    const path = '/admin/moderation-cases/' + ticket.id;
    const review = (a) => write(a, path, { action: 'dismiss', note: 'Reviewed' }, 'patch');
    expect((await review(specialist)).status).toBe(403);
    expect((await review(reviewer)).status).toBe(200);
    expect(
      (await write(c, '/me/appeals/' + ticket.id, { reason: 'Please review again' })).status,
    ).toBe(200);
    await db.query(
      "UPDATE admin_assignments SET level='national',city_id=NULL,duty='appeals' WHERE user_id=$1",
      [reviewer.uid],
    );
    expect((await review(reviewer)).status).toBe(403);
    expect((await review(specialist)).status).toBe(200);
  });
});
