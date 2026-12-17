import { TOTP } from 'otpauth';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import pg from 'pg';
import argon2 from 'argon2';
import { mkdtemp, readdir, mkdir, copyFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { config } from '../src/config.js';
import { captchaText } from '../src/captcha.js';
import { createApp } from '../src/app.js';
import { migrate } from '../scripts/migrate.js';
import { demoPdf } from '../scripts/seed.js';
const testUrl = process.env.TEST_DATABASE_URL;
if (testUrl) {
  const test = new URL(testUrl),
    main = new URL(config.databaseUrl);
  if (!/test/i.test(test.pathname) || (test.host === main.host && test.pathname === main.pathname))
    throw new Error('TEST_DATABASE_URL must name a separate test database');
}
const suite = testUrl ? describe : describe.skip;
suite('PostgreSQL API integration (separate test database)', () => {
  let pool,
    app,
    directory,
    candidate,
    employer,
    otherEmployer,
    admin,
    job,
    cv,
    application,
    candidateId,
    employerId,
    cityId,
    categoryId;
  const run = randomUUID().slice(0, 8),
    password = 'DemoPassword123!';
  async function client(role, label) {
    const agent = request.agent(app);
    const csrf = (await agent.get('/api/v1/auth/csrf')).body.data.token;
    const answer = captchaText((await agent.get('/api/v1/auth/challenge')).body.data.id);
    const registered = await agent
      .post('/api/v1/auth/register')
      .set('X-CSRF-Token', csrf)
      .set('X-Challenge', String(answer))
      .send({ name: `Test ${label}`, email: `${label}.${run}@test.local`, password, role });
    expect(registered.status).toBe(201);
    const user = registered.body.data;
    const code = (await agent.get('/api/v1/me/verification')).body.data.demoCode;
    expect((await mutate(agent, 'post', '/api/v1/auth/verify-email', { code })).status).toBe(200);
    agent.user = user;
    return agent;
  }
  async function mutate(agent, method, url, body) {
    const csrf = (await agent.get('/api/v1/auth/csrf')).body.data.token;
    const answer = url.endsWith('/auth/login')
      ? captchaText((await agent.get('/api/v1/auth/challenge?action=login')).body.data.id)
      : url.endsWith('/auth/register')
        ? captchaText((await agent.get('/api/v1/auth/challenge')).body.data.id)
        : null;
    const call = agent[method](url).set('X-CSRF-Token', csrf);
    if (answer) call.set('X-Challenge', answer);
    if (method === 'post' && url.endsWith('/employer/jobs') && body.status === 'published') {
      const draft = await call.send({ ...body, status: 'draft' });
      if (draft.status !== 201) return draft;
      const result = await checkout(agent, draft.body.data.id);
      draft.body.data = result.body.data;
      return draft;
    }
    return call.send(body);
  }
  async function phoneContact(agent) {
    const phone = '09' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
    const sent = await mutate(agent, 'post', '/api/v1/me/phone/request', { phone });
    expect(sent.status).toBe(200);
    expect(
      (
        await mutate(agent, 'post', '/api/v1/me/phone/verify', {
          phone,
          code: sent.body.data.demoCode,
        })
      ).status,
    ).toBe(200);
    return { name: agent.user.name, phone };
  }
  async function checkout(agent, jobId) {
    const order = await mutate(agent, 'post', '/api/v1/payment-orders', {
      jobId,
      plan: 'standard',
    });
    expect(order.status).toBe(201);
    const paid = await mutate(
      agent,
      'post',
      '/api/v1/payment-orders/' + order.body.data.id + '/simulate',
      { paid: true },
    );
    expect(paid.status).toBe(200);
    return agent.get('/api/v1/employer/jobs/' + jobId);
  }
  async function upload(
    agent,
    buffer = demoPdf(`Name: ${agent.user.name}`, agent.user.email),
    name = 'CV.pdf',
  ) {
    const csrf = (await agent.get('/api/v1/auth/csrf')).body.data.token;
    return agent
      .post('/api/v1/me/cvs')
      .set('X-CSRF-Token', csrf)
      .attach('file', buffer, { filename: name, contentType: 'application/pdf' });
  }
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testUrl });
    await migrate(pool);
    directory = await mkdtemp(path.join(tmpdir(), 'dacs2-api-'));
    process.env.JOBRADIUS_TEST = 'true';
    app = createApp({ pool, cvDirectory: directory });
    cityId = (
      await pool.query(
        "INSERT INTO cities(code,name_vi,name_en) VALUES('TEST','Khu vực kiểm thử','Test city') ON CONFLICT(code) DO UPDATE SET code=EXCLUDED.code RETURNING id",
      )
    ).rows[0].id;
    categoryId = (
      await pool.query(
        "INSERT INTO job_categories(code,name_vi,name_en) VALUES('test','Ngành kiểm thử','Test category') ON CONFLICT(code) DO UPDATE SET code=EXCLUDED.code RETURNING id",
      )
    ).rows[0].id;
    candidate = await client('candidate', 'candidate');
    candidateId = candidate.user.id;
    employer = await client('employer', 'employer');
    employerId = employer.user.id;
    otherEmployer = await client('employer', 'other');
    const hash = await argon2.hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
    await pool.query(
      "INSERT INTO users(email,name,role,password_hash,verified_at) VALUES($1,'Test admin','admin',$2,now())",
      [`admin.${run}@test.local`, hash],
    );
    await pool.query(
      "INSERT INTO admin_assignments(user_id,level) SELECT id,'root' FROM users WHERE email=$1",
      [`admin.${run}@test.local`],
    );
    admin = request.agent(app);
    await mutate(admin, 'post', '/api/v1/auth/login', {
      email: `admin.${run}@test.local`,
      password,
    });
    const mfa = (await admin.get('/api/v1/auth/admin-mfa')).body.data;
    expect(
      (
        await mutate(admin, 'post', '/api/v1/auth/admin-mfa', {
          code: new TOTP({ secret: mfa.secret }).generate(),
        })
      ).status,
    ).toBe(200);
    const company = await mutate(employer, 'post', '/api/v1/employer/company', {
      name: 'Công ty Kiểm thử',
      description: 'Mô tả kiểm thử',
      website: '',
      contactEmail: 'test@test.local',
      phone: '0900000000',
    });
    expect(company.status).toBe(201);
    await pool.query("UPDATE companies SET verification='verified' WHERE owner_id=$1", [
      employerId,
    ]);
    const created = await mutate(employer, 'post', '/api/v1/employer/jobs', {
      title: 'Lập trình viên có dấu',
      description: 'Phát triển phần mềm',
      requirements: 'JavaScript',
      benefits: 'Đào tạo',
      categoryId,
      cityId,
      employmentType: 'full_time',
      workMode: 'onsite',
      requiredExperience: 0,
      salaryMin: 10000000,
      salaryMax: 20000000,
      address: 'Địa chỉ thử nghiệm',
      lat: 0,
      lng: 0,
      deadline: '2099-12-31',
      status: 'published',
    });
    expect(created.status).toBe(201);
    job = created.body.data;
    const uploaded = await upload(candidate);
    expect(uploaded.status).toBe(201);
    cv = uploaded.body.data;
  }, 60000);
  afterAll(async () => {
    await pool?.end();
  });
  it('persists ordered skills, preserves omitted fields and rejects invalid data and foreign roles', async () => {
    const saved = await mutate(candidate, 'patch', '/api/v1/me/profile', {
      skills: [' C++ ', 'Giao   tiếp', 'c++'],
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data.skills).toEqual(['C++', 'Giao tiếp']);
    await mutate(candidate, 'patch', '/api/v1/me/profile', { bio: 'Profile with skills' });
    expect((await candidate.get('/api/v1/me/profile')).body.data.skills).toEqual([
      'C++',
      'Giao tiếp',
    ]);
    for (const skills of [[''], ['x'.repeat(41)], Array.from({ length: 11 }, (_, i) => `${i}`)]) {
      const result = await mutate(candidate, 'patch', '/api/v1/me/profile', { skills });
      expect(result.status).toBe(422);
      expect(Object.keys(result.body.error.fields).some((key) => key.startsWith('skills'))).toBe(
        true,
      );
    }
    expect(
      (await mutate(employer, 'patch', '/api/v1/me/profile', { skills: ['SQL'] })).status,
    ).toBe(403);
    expect((await mutate(admin, 'patch', '/api/v1/me/profile', { skills: ['SQL'] })).status).toBe(
      403,
    );
    const counts = await pool.query(
      'SELECT count(*)::int total FROM schema_migrations WHERE version=$1',
      ['002_profile_skills.sql'],
    );
    expect(counts.rows[0].total).toBe(1);
  });
  it('requires a fresh login CAPTCHA even with valid credentials', async () => {
    const guest = request.agent(app);
    const token = (await guest.get('/api/v1/auth/csrf')).body.data.token;
    const login = (answer) =>
      guest
        .post('/api/v1/auth/login')
        .set('X-CSRF-Token', token)
        .set('X-Challenge', answer)
        .send({ email: candidate.user.email, password });
    expect((await login('')).body.error.code).toBe('CHALLENGE_FAILED');
    const registration = (await guest.get('/api/v1/auth/challenge')).body.data;
    expect((await login(captchaText(registration.id))).body.error.code).toBe('CHALLENGE_FAILED');
    const challenge = (await guest.get('/api/v1/auth/challenge?action=login')).body.data;
    expect((await login('000000')).body.error.code).toBe('CHALLENGE_FAILED');
    expect((await login(captchaText(challenge.id))).body.error.code).toBe('CHALLENGE_FAILED');
    expect((await guest.get('/api/v1/auth/me')).body.data).toBeNull();
  });
  it('rotates authentication CSRF, rejects missing tokens and role escalation', async () => {
    const guest = request.agent(app);
    const old = (await guest.get('/api/v1/auth/csrf')).body.data.token;
    const escalation = await guest
      .post('/api/v1/auth/register')
      .set('X-CSRF-Token', old)
      .send({ name: 'Hacker', email: `hack.${run}@test.local`, password, role: 'admin' });
    expect(escalation.status).toBe(422);
    expect(
      (await guest.post('/api/v1/auth/login').send({ email: candidate.user.email, password }))
        .status,
    ).toBe(403);
    expect((await candidate.get('/api/v1/employer/jobs')).status).toBe(403);
    const loginAnswer = captchaText(
      (await guest.get('/api/v1/auth/challenge?action=login')).body.data.id,
    );
    const logged = await guest
      .post('/api/v1/auth/login')
      .set('X-CSRF-Token', old)
      .set('X-Challenge', loginAnswer)
      .send({ email: candidate.user.email, password });
    expect(logged.status).toBe(200);
    expect((await guest.get('/api/v1/auth/csrf')).body.data.token).not.toBe(old);
    expect((await guest.post('/api/v1/auth/logout').set('X-CSRF-Token', old)).status).toBe(403);
  });
  it('supports accent insensitive search, zero coordinates, shared map filters and stable pagination', async () => {
    const query = { q: 'lap trinh vien co dau', lat: 0, lng: 0, radiusKm: 3, sort: 'distance_asc' };
    const list = await request(app).get('/api/v1/jobs').query(query);
    expect(list.status).toBe(200);
    expect(list.body.data.some((j) => j.id === job.id)).toBe(true);
    expect(list.body.data.find((j) => j.id === job.id).distanceKm).toBe(0);
    const map = await request(app).get('/api/v1/jobs/map').query(query);
    expect(map.body.data.map((j) => j.id)).toEqual(list.body.data.map((j) => j.id));
    expect((await request(app).get('/api/v1/jobs').query({ lat: 0 })).status).toBe(422);
    const literal = await request(app).get('/api/v1/jobs').query({ q: '%_' });
    expect(literal.body.data).toEqual([]);
  });
  it('ranks literal skills ahead of related roles and applies the same expansion to the map', async ({
    onTestFinished,
  }) => {
    const created = [];
    onTestFinished(async () => {
      await pool.query("UPDATE jobs SET status='closed' WHERE id=ANY($1::uuid[])", [created]);
    });
    const make = async (title, description, requirements, skills, salary) => {
      const { rows } = await pool.query(
        `INSERT INTO jobs(company_id,title,description,requirements,required_skills,category_id,city_id,
          employment_type,work_mode,address,lat,lng,deadline,due_at,status,published_at,salary_min,salary_max)
          VALUES ($1,$2,$3,$4,$5,$6,$7,'full_time','onsite','Test',-33.95,151.2,'2099-01-01',
            '2099-01-02','published',now(),$8,$8) RETURNING id`,
        [job.company.id, title, description, requirements, skills, categoryId, cityId, salary],
      );
      created.push(rows[0].id);
      return rows[0].id;
    };
    const description = await make('Web developer', 'Thành thạo HTML', 'Web', [], 101);
    const requirement = await make('Web designer', 'Web', 'Nắm vững HTML5', [], 102);
    const skill = await make('Web editor', 'Web', 'Web', ['html'], 103);
    const role = await make('Frontend Developer', 'Web', 'Web', [], 104);
    const prose = await make('Developer', 'Giỏi Front-end', 'Web', [], 105);
    const unrelated = await make('Backend', 'JavaScript', 'Web', ['XHTML'], 106);
    const query = { q: ' hTmL ', lat: -33.95, lng: 151.2, radiusKm: 3, cityId };
    const find = async (params = {}, path = '/api/v1/jobs') => {
      const result = await request(app)
        .get(path)
        .query({ ...query, ...params });
      expect(result.status).toBe(200);
      return result.body;
    };
    const list = await find();
    expect(list.meta.total).toBe(5);
    const ids = list.data.map((row) => row.id);
    expect(ids.slice(0, 3).sort()).toEqual([description, requirement, skill].sort());
    expect(ids.slice(3).sort()).toEqual([role, prose].sort());
    expect(list.data.slice(3).map((row) => row.relatedTerm)).toEqual(['frontend', 'frontend']);
    expect((await find({}, '/api/v1/jobs/map')).data.map((row) => row.id)).toEqual(ids);
    expect((await find({ pageSize: 3, page: 2 })).data.map((row) => row.id)).toEqual(ids.slice(3));
    expect((await find({ salaryMin: 104, sort: 'salary_desc' })).data.map((row) => row.id)).toEqual(
      [prose, role],
    );
    expect((await find({ workMode: 'remote' })).data).toEqual([]);
    expect((await find({ q: 'lap trinh giao dien web' })).data.map((row) => row.id).sort()).toEqual(
      [role, prose].sort(),
    );
    expect((await find({ q: 'Java' })).data).toEqual([]);
    expect((await find({ q: 'Senior Frontend' })).data).toEqual([]);
    expect((await find({ q: 'XHTML' })).data.map((row) => row.id)).toEqual([unrelated]);
  });
  it('rejects invalid uploads without leaving files and protects private downloads', async () => {
    const before = await readdir(directory);
    expect((await upload(candidate, Buffer.from('not a PDF'), 'fake.pdf')).status).toBe(422);
    expect((await upload(candidate, demoPdf(), 'fake.exe')).status).toBe(422);
    expect(await readdir(directory)).toEqual(before);
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1);
    demoPdf().copy(oversized);
    expect((await upload(candidate, oversized)).body.error.code).toBe('FILE_TOO_LARGE');
    expect(await readdir(directory)).toEqual(before);
    expect((await admin.get(`/api/v1/me/cvs/${cv.id}/download`)).status).toBe(403);
    const downloaded = await candidate.get(`/api/v1/me/cvs/${cv.id}/download`);
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers['content-disposition']).toContain('attachment');
    expect(downloaded.headers['cache-control']).toBe('private, no-store');
  });
  it('downloads owned CVs from a hidden configured directory while preserving private attachment headers', async () => {
    const hiddenDirectory = path.join(directory, '.private-cvs');
    await mkdir(hiddenDirectory);
    const record = (await pool.query('SELECT stored_name FROM cvs WHERE id=$1', [cv.id])).rows[0];
    await copyFile(
      path.join(directory, record.stored_name),
      path.join(hiddenDirectory, record.stored_name),
    );
    const hiddenApp = createApp({ pool, cvDirectory: hiddenDirectory });
    const person = request.agent(hiddenApp);
    const csrf = (await person.get('/api/v1/auth/csrf')).body.data.token;
    const answer = captchaText(
      (await person.get('/api/v1/auth/challenge?action=login')).body.data.id,
    );
    await person
      .post('/api/v1/auth/login')
      .set('X-Challenge', answer)
      .set('X-CSRF-Token', csrf)
      .send({ email: `candidate.${run}@test.local`, password })
      .expect(200);
    const downloaded = await person
      .get(`/api/v1/me/cvs/${cv.id}/download`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });
    expect(downloaded.status).toBe(200);
    expect(downloaded.body).toEqual(await readFile(path.join(hiddenDirectory, record.stored_name)));
    expect(downloaded.headers['content-disposition']).toContain('attachment');
    expect(downloaded.headers['content-type']).toContain('application/pdf');
    expect(downloaded.headers['cache-control']).toBe('private, no-store');
    expect((await request(hiddenApp).get(`/api/v1/me/cvs/${cv.id}/download`)).status).toBe(401);
  });
  it('serializes concurrent apply, retains snapshots, blocks cross company access', async () => {
    const csrf = (await candidate.get('/api/v1/auth/csrf')).body.data.token;
    const { profileRevision } = (await candidate.get('/api/v1/me/profile')).body.data;
    const contact = await phoneContact(candidate);
    const results = await Promise.all([
      candidate.post(`/api/v1/jobs/${job.id}/applications`).set('X-CSRF-Token', csrf).send({
        cvId: cv.id,
        reviewedCvId: cv.id,
        contact,
        profileRevision,
        coverLetter: 'Original letter',
      }),
      candidate.post(`/api/v1/jobs/${job.id}/applications`).set('X-CSRF-Token', csrf).send({
        cvId: cv.id,
        reviewedCvId: cv.id,
        contact,
        profileRevision,
        coverLetter: 'Original letter',
      }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    application = results.find((r) => r.status === 201).body.data;
    expect(application.candidateSnapshot.skills).toEqual(['teamwork', 'communication']);
    await mutate(candidate, 'patch', '/api/v1/me/profile', {
      name: 'Changed name',
      bio: 'Changed bio',
      skills: [],
    });
    const saved = await candidate.get(`/api/v1/me/applications/${application.id}`);
    expect(saved.body.data.candidateSnapshot.name).toBe(`Test candidate`);
    expect(saved.body.data.candidateSnapshot.skills).toEqual(['teamwork', 'communication']);
    expect((await candidate.get('/api/v1/me/profile')).body.data.skills).toEqual([]);
    expect((await employer.head(`/api/v1/employer/applications/${application.id}/cv`)).status).toBe(
      200,
    );
    expect(
      (await otherEmployer.head(`/api/v1/employer/applications/${application.id}/cv`)).status,
    ).toBe(404);
    expect((await admin.head(`/api/v1/employer/applications/${application.id}/cv`)).status).toBe(
      403,
    );
    expect(saved.body.data.coverLetter).toBe('Original letter');
    expect(saved.body.data.events).toHaveLength(1);
    await mutate(employer, 'patch', `/api/v1/employer/jobs/${job.id}`, {
      title: 'Changed job title',
      salaryMin: 30000000,
      salaryMax: 40000000,
    });
    expect(
      (await candidate.get(`/api/v1/me/applications/${application.id}`)).body.data.jobSnapshot
        .title,
    ).toBe(job.title);
    expect(
      (await candidate.get(`/api/v1/me/applications/${application.id}`)).body.data.jobSnapshot
        .salaryMin,
    ).toBe(10000000);
    expect(
      (await otherEmployer.get(`/api/v1/employer/applications/${application.id}`)).status,
    ).toBe(404);
    expect(
      (await otherEmployer.get(`/api/v1/employer/applications/${application.id}/cv`)).status,
    ).toBe(404);
    expect(
      (await mutate(otherEmployer, 'patch', `/api/v1/employer/jobs/${job.id}`, { title: 'Stolen' }))
        .status,
    ).toBe(404);
  });
  it('conflicts concurrent status changes and redacts withdrawn applications', async () => {
    const moved = await mutate(
      employer,
      'patch',
      `/api/v1/employer/applications/${application.id}/status`,
      { expectedStatus: 'submitted', status: 'reviewing', note: 'Personal interview note' },
    );
    expect(moved.status).toBe(200);
    expect(
      (
        await mutate(employer, 'patch', `/api/v1/employer/applications/${application.id}/status`, {
          expectedStatus: 'submitted',
          status: 'rejected',
        })
      ).status,
    ).toBe(409);
    const csrfCandidate = (await candidate.get('/api/v1/auth/csrf')).body.data.token,
      csrfEmployer = (await employer.get('/api/v1/auth/csrf')).body.data.token;
    const changes = await Promise.all([
      candidate
        .patch(`/api/v1/me/applications/${application.id}/withdraw`)
        .set('X-CSRF-Token', csrfCandidate)
        .send({ expectedStatus: 'reviewing' }),
      employer
        .patch(`/api/v1/employer/applications/${application.id}/status`)
        .set('X-CSRF-Token', csrfEmployer)
        .send({
          expectedStatus: 'reviewing',
          status: 'interview_invited',
          note: 'Please interview',
        }),
    ]);
    expect(changes.map((r) => r.status).sort()).toEqual([200, 409]);
    const current = (await candidate.get(`/api/v1/me/applications/${application.id}`)).body.data;
    if (current.status !== 'withdrawn')
      expect(
        (
          await mutate(candidate, 'patch', `/api/v1/me/applications/${application.id}/withdraw`, {
            expectedStatus: current.status,
          })
        ).status,
      ).toBe(200);
    const withdrawn = (await employer.get(`/api/v1/employer/applications/${application.id}`)).body
      .data;
    expect(Object.keys(withdrawn).sort()).toEqual([
      'companyName',
      'createdAt',
      'id',
      'jobId',
      'jobTitle',
      'status',
      'updatedAt',
    ]);
    expect(withdrawn.jobTitle).toBe('Changed job title');
    for (const key of [
      'candidateId',
      'candidateSnapshot',
      'jobSnapshot',
      'cvId',
      'cv',
      'coverLetter',
      'events',
    ])
      expect(withdrawn).not.toHaveProperty(key);
    const list = (await employer.get('/api/v1/employer/applications')).body.data.find(
      (a) => a.id === application.id,
    );
    expect(list).toEqual(withdrawn);
    expect((await employer.get(`/api/v1/employer/applications/${application.id}/cv`)).status).toBe(
      404,
    );
    expect(
      (await candidate.get(`/api/v1/me/applications/${application.id}`)).body.data
        .candidateSnapshot,
    ).toBeTruthy();
    expect(
      (await mutate(candidate, 'post', `/api/v1/jobs/${job.id}/applications`, { cvId: cv.id }))
        .status,
    ).toBe(409);
  });
  it('hides public jobs atomically while preserving history and audits administration', async () => {
    const reported = await mutate(candidate, 'post', `/api/v1/jobs/${job.id}/reports`, {
      reason: 'inaccurate',
      description: 'Test report',
    });
    expect(reported.status).toBe(201);
    const action = await mutate(admin, 'patch', `/api/v1/admin/reports/${reported.body.data.id}`, {
      action: 'hide_job',
      note: 'Test moderation',
    });
    expect(action.status).toBe(200);
    expect((await request(app).get(`/api/v1/jobs/${job.id}`)).status).toBe(404);
    expect((await candidate.get(`/api/v1/me/applications/${application.id}`)).status).toBe(200);
    expect((await employer.get(`/api/v1/employer/jobs/${job.id}`)).body.data.hiddenReason).toBe(
      'Test moderation',
    );
    expect(
      Number(
        (
          await pool.query(
            'SELECT count(*) count FROM audit_logs WHERE actor_id=(SELECT id FROM users WHERE email=$1)',
            [`admin.${run}@test.local`],
          )
        ).rows[0].count,
      ),
    ).toBeGreaterThanOrEqual(2);
    await mutate(admin, 'patch', `/api/v1/admin/jobs/${job.id}/moderation`, {
      hidden: false,
      reason: '',
    });
    expect((await request(app).get(`/api/v1/jobs/${job.id}`)).status).toBe(200);
    const stats = await admin.get('/api/v1/admin/stats');
    expect(stats.status).toBe(200);
    expect(stats.body.data.applications).toBeGreaterThan(0);
  });
  it('invalidates old sessions on lock then unlock and password change, permits anonymous CSRF refresh', async () => {
    const reviewer = request.agent(app);
    const email = 'reviewer.' + run + '@test.local';
    await pool.query(
      `WITH u AS (INSERT INTO users(email,name,role,password_hash,verified_at)
      SELECT $1,'Reviewer','admin',password_hash,now() FROM users WHERE email=$2 RETURNING id)
      INSERT INTO admin_assignments(user_id,level) SELECT id,'root' FROM u`,
      [email, 'admin.' + run + '@test.local'],
    );
    await mutate(reviewer, 'post', '/api/v1/auth/login', { email, password });
    const { secret } = (await reviewer.get('/api/v1/auth/admin-mfa')).body.data;
    await mutate(reviewer, 'post', '/api/v1/auth/admin-mfa', {
      code: new TOTP({ secret }).generate(),
    });
    for (const status of ['blocked', 'active']) {
      const ticket = await mutate(
        admin,
        'patch',
        '/api/v1/admin/users/' + candidateId + '/status',
        { status, reason: 'Independent review' },
      );
      expect(ticket.status).toBe(202);
      const route = '/api/v1/admin/moderation-cases/' + ticket.body.data.id;
      const body = { action: status === 'active' ? 'restore' : 'hide', note: 'Checked' };
      expect((await mutate(admin, 'patch', route, body)).status).toBe(403);
      expect((await mutate(reviewer, 'patch', route, body)).status).toBe(200);
    }
    expect((await candidate.get('/api/v1/me/profile')).status).toBe(401);
    expect((await candidate.get('/api/v1/auth/csrf')).status).toBe(200);
    await mutate(candidate, 'post', '/api/v1/auth/login', {
      email: candidate.user.email,
      password,
    });
    const second = request.agent(app);
    await mutate(second, 'post', '/api/v1/auth/login', { email: candidate.user.email, password });
    expect(
      (
        await mutate(candidate, 'patch', '/api/v1/me/password', {
          currentPassword: password,
          newPassword: 'DifferentPassword123!',
        })
      ).body.data,
    ).toBeNull();
    expect((await candidate.get('/api/v1/me/profile')).status).toBe(401);
    expect((await second.get('/api/v1/me/profile')).status).toBe(401);
    expect((await second.get('/api/v1/auth/csrf')).status).toBe(200);
  });
  it('enforces an absolute eight hour login lifetime independent of the store expiry', async () => {
    const user = await client('candidate', 'expiry');
    await pool.query(
      `UPDATE sessions SET sess=jsonb_set(sess::jsonb,'{authenticatedAt}',to_jsonb($2::bigint))::json WHERE sess->>'userId'=$1`,
      [user.user.id, Date.now() - 8 * 60 * 60 * 1000 - 1000],
    );
    expect((await user.get('/api/v1/me/profile')).status).toBe(401);
    expect((await user.get('/api/v1/auth/csrf')).status).toBe(200);
  });
  it('rejects a foreign or archived CV and serializes upload quotas including archived files', async () => {
    const person = await client('candidate', 'quota');
    const own = (await upload(person)).body.data;
    expect(
      (await mutate(person, 'post', `/api/v1/jobs/${job.id}/applications`, { cvId: cv.id })).status,
    ).toBe(404);
    await mutate(person, 'patch', `/api/v1/me/cvs/${own.id}/archive`, { archived: true });
    expect(
      (await mutate(person, 'post', `/api/v1/jobs/${job.id}/applications`, { cvId: own.id }))
        .status,
    ).toBe(409);
    expect((await person.get(`/api/v1/me/cvs/${cv.id}/download`)).status).toBe(404);
    for (let i = 0; i < 19; i++)
      await pool.query(
        'INSERT INTO cvs(user_id,original_name,stored_name,size,archived) VALUES($1,$2,$3,100,true)',
        [person.user.id, `quota${i}.pdf`, `${randomUUID()}.pdf`],
      );
    const before = await readdir(directory);
    expect((await upload(person)).body.error.code).toBe('CV_QUOTA_EXCEEDED');
    expect(await readdir(directory)).toEqual(before);
  });
  it('orders close/apply and archive/apply races without partial applications or events', async () => {
    const person = await client('candidate', 'race');
    const own = (await upload(person)).body.data;
    const contact = await phoneContact(person);
    const { profileRevision } = (await person.get('/api/v1/me/profile')).body.data;
    const create = () =>
      mutate(employer, 'post', '/api/v1/employer/jobs', {
        title: 'Race job',
        description: 'Description',
        requirements: 'Requirements',
        categoryId,
        employmentType: 'full_time',
        workMode: 'remote',
        deadline: '2099-12-31',
        status: 'published',
      });
    const j = (await create()).body.data;
    const ct = (await person.get('/api/v1/auth/csrf')).body.data.token,
      et = (await employer.get('/api/v1/auth/csrf')).body.data.token;
    const [applied, closed] = await Promise.all([
      person
        .post(`/api/v1/jobs/${j.id}/applications`)
        .set('X-CSRF-Token', ct)
        .send({ cvId: own.id, contact, reviewedCvId: own.id, profileRevision }),
      employer
        .patch(`/api/v1/employer/jobs/${j.id}/status`)
        .set('X-CSRF-Token', et)
        .send({ status: 'closed', expectedStatus: 'published' }),
    ]);
    expect(closed.status).toBe(200);
    expect([201, 409]).toContain(applied.status);
    const count = Number(
      (await pool.query('SELECT count(*) count FROM applications WHERE job_id=$1', [j.id])).rows[0]
        .count,
    );
    expect(count).toBe(applied.status === 201 ? 1 : 0);
    const j2 = (await create()).body.data;
    const [second, archived] = await Promise.all([
      person
        .post(`/api/v1/jobs/${j2.id}/applications`)
        .set('X-CSRF-Token', ct)
        .send({ cvId: own.id, contact, reviewedCvId: own.id, profileRevision }),
      person
        .patch(`/api/v1/me/cvs/${own.id}/archive`)
        .set('X-CSRF-Token', ct)
        .send({ archived: true }),
    ]);
    expect(archived.status).toBe(200);
    expect([201, 409]).toContain(second.status);
    if (second.status === 201)
      expect(
        (await person.get(`/api/v1/me/applications/${second.body.data.id}`)).body.data.events,
      ).toHaveLength(1);
  });
  it('publishes complete drafts atomically and computes the next Vietnam midnight', async () => {
    const created = await mutate(employer, 'post', '/api/v1/employer/jobs', {
      title: 'Incomplete draft',
    });
    expect(created.status).toBe(201);
    const id = created.body.data.id;
    expect(
      (
        await mutate(employer, 'patch', `/api/v1/employer/jobs/${id}/status`, {
          status: 'published',
        })
      ).status,
    ).toBe(422);
    const filled = await mutate(employer, 'patch', `/api/v1/employer/jobs/${id}`, {
      description: 'Description',
      requirements: 'Requirements',
      categoryId,
      employmentType: 'full_time',
      workMode: 'remote',
      deadline: '2099-01-01',
    });
    expect(filled.status).toBe(200);
    const published = await mutate(employer, 'patch', `/api/v1/employer/jobs/${id}/status`, {
      status: 'published',
      expectedStatus: 'draft',
    });
    expect(published.status).toBe(409);
    expect(published.body.error.code).toBe('PAYMENT_REQUIRED');
    const live = await checkout(employer, id);
    expect(new Date(live.body.data.dueAt).getTime()).toBeLessThan(Date.now() + 31 * 86400000);
    expect(live.body.data.deadline).toBe('2099-01-01');
  });
  it('enforces mixed NULL CHECK constraints directly in PostgreSQL', async () => {
    for (const [columns, values] of [
      ['salary_min,salary_max', 'NULL,10'],
      ['lat,lng', '0,NULL'],
    ])
      await expect(
        pool.query(`INSERT INTO jobs(company_id,${columns}) VALUES($1,${values})`, [
          job.company.id,
        ]),
      ).rejects.toMatchObject({ code: '23514' });
  });
  it('combines salary overlap filters with AND and excludes negotiated salaries', async () => {
    const title = `Wage ${run}`;
    const make = (body) =>
      mutate(employer, 'post', '/api/v1/employer/jobs', {
        title,
        description: 'Salary test',
        requirements: 'Requirements',
        categoryId,
        employmentType: 'full_time',
        workMode: 'remote',
        deadline: '2099-01-01',
        status: 'published',
        ...body,
      });
    const low = (await make({ salaryMin: 100, salaryMax: 200 })).body.data,
      high = (await make({ salaryMin: 300, salaryMax: 400 })).body.data,
      negotiated = (await make({ salaryMin: null, salaryMax: null })).body.data;
    const overlap = await request(app).get('/api/v1/jobs').query({
      q: title,
      salaryMin: 150,
      salaryMax: 350,
      workMode: 'remote',
      categoryId,
      sort: 'salary_desc',
    });
    expect(overlap.status).toBe(200);
    expect(overlap.body.data.map((j) => j.id)).toEqual([high.id, low.id]);
    expect(overlap.body.data.some((j) => j.id === negotiated.id)).toBe(false);
    expect(
      (
        await request(app)
          .get('/api/v1/jobs')
          .query({ q: title, salaryMin: 150, workMode: 'onsite' })
      ).body.data,
    ).toEqual([]);
    expect(
      (await request(app).get('/api/v1/jobs').query({ q: title, salaryMax: 50 })).body.data,
    ).toEqual([]);
    const page1 = await request(app)
        .get('/api/v1/jobs')
        .query({ q: title, sort: 'salary_desc', pageSize: 1, page: 1 }),
      page2 = await request(app)
        .get('/api/v1/jobs')
        .query({ q: title, sort: 'salary_desc', pageSize: 1, page: 2 });
    expect(page1.body.data[0].id).toBe(high.id);
    expect(page2.body.data[0].id).toBe(low.id);
  });
  it('uses Haversine for boundary inclusion and excludes remote jobs from map and radius', async () => {
    const title = `Boundary ${run}`;
    const base = {
      title,
      description: 'Boundary test',
      requirements: 'Requirements',
      categoryId,
      cityId,
      employmentType: 'full_time',
      workMode: 'onsite',
      address: 'Test address',
      lat: 0,
      deadline: '2099-01-01',
      status: 'published',
    };
    const inside = (
        await mutate(employer, 'post', '/api/v1/employer/jobs', {
          ...base,
          lng: 2.999 / ((6371.0088 * Math.PI) / 180),
        })
      ).body.data,
      outside = (
        await mutate(employer, 'post', '/api/v1/employer/jobs', {
          ...base,
          lng: 3.001 / ((6371.0088 * Math.PI) / 180),
        })
      ).body.data,
      remote = (
        await mutate(employer, 'post', '/api/v1/employer/jobs', {
          ...base,
          workMode: 'remote',
          lat: null,
          lng: null,
        })
      ).body.data;
    const radius = await request(app)
      .get('/api/v1/jobs')
      .query({ q: title, lat: 0, lng: 0, radiusKm: 3 });
    expect(radius.status).toBe(200);
    expect(radius.body.data.map((j) => j.id)).toEqual([inside.id]);
    expect(radius.body.data.some((j) => [outside.id, remote.id].includes(j.id))).toBe(false);
    expect(
      (await request(app).get('/api/v1/jobs/map').query({ q: title })).body.data.some(
        (j) => j.id === remote.id,
      ),
    ).toBe(false);
    expect(
      (await request(app).get('/api/v1/jobs').query({ q: title })).body.data.some(
        (j) => j.id === remote.id,
      ),
    ).toBe(true);
  });
  it('truncates map results at 200 with an exact total count', async () => {
    const title = `Cap ${run}`;
    await pool.query(
      `INSERT INTO jobs(company_id,title,description,requirements,category_id,city_id,employment_type,work_mode,address,lat,lng,deadline,due_at,status,published_at) SELECT $1,$2||' '||n,'Map limit test','Requirements',$3,$4,'full_time','onsite','Test address',0,0,'2099-01-01','2099-01-01T17:00:00Z','published',now() FROM generate_series(1,205) n`,
      [job.company.id, title, categoryId, cityId],
    );
    const map = await request(app).get('/api/v1/jobs/map').query({ q: title });
    expect(map.status).toBe(200);
    expect(map.body.data).toHaveLength(200);
    expect(map.body.meta).toEqual({ totalMappable: 205, truncated: true, limit: 200 });
  });
  it('serializes apply versus admin hide and preserves exactly one initial event and snapshot', async () => {
    const person = await client('candidate', 'hide_race');
    const cvResponse = await upload(person);
    expect(cvResponse.status).toBe(201);
    const own = cvResponse.body.data;
    const contact = await phoneContact(person);
    const { profileRevision } = (await person.get('/api/v1/me/profile')).body.data;
    const candidateToken = (await person.get('/api/v1/auth/csrf')).body.data.token;
    const adminToken = (await admin.get('/api/v1/auth/csrf')).body.data.token;
    for (let round = 0; round < 3; round++) {
      const created = await mutate(employer, 'post', '/api/v1/employer/jobs', {
        title: `Hide race ${run}-${round}`,
        description: 'Original public description',
        requirements: 'Original requirements',
        categoryId,
        employmentType: 'full_time',
        workMode: 'remote',
        deadline: '2099-01-01',
        status: 'published',
      });
      expect(created.status).toBe(201);
      const target = created.body.data;
      const [applied, hidden] = await Promise.all([
        person
          .post(`/api/v1/jobs/${target.id}/applications`)
          .set('X-CSRF-Token', candidateToken)
          .send({
            cvId: own.id,
            contact,
            reviewedCvId: own.id,
            profileRevision,
            coverLetter: 'Immutable original letter',
          }),
        admin
          .patch(`/api/v1/admin/jobs/${target.id}/moderation`)
          .set('X-CSRF-Token', adminToken)
          .send({ hidden: true, reason: 'Concurrent test moderation' }),
      ]);
      expect(hidden.status).toBe(200);
      expect([201, 404]).toContain(applied.status);
      expect((await request(app).get(`/api/v1/jobs/${target.id}`)).status).toBe(404);
      expect((await request(app).get('/api/v1/jobs').query({ q: target.title })).body.data).toEqual(
        [],
      );
      const persisted = (
        await pool.query('SELECT * FROM applications WHERE job_id=$1 AND candidate_id=$2', [
          target.id,
          person.user.id,
        ])
      ).rows;
      const events = (
        await pool.query(
          'SELECT e.* FROM application_events e JOIN applications a ON a.id=e.application_id WHERE a.job_id=$1 AND a.candidate_id=$2',
          [target.id, person.user.id],
        )
      ).rows;
      if (applied.status === 201) {
        expect(persisted).toHaveLength(1);
        expect(events).toHaveLength(1);
        expect(events[0].to_status).toBe('submitted');
        expect(persisted[0].candidate_snapshot.name).toBe(person.user.name);
        expect(persisted[0].job_snapshot.title).toBe(target.title);
        expect(persisted[0].job_snapshot.hidden).toBe(false);
        expect(persisted[0].cover_letter).toBe('Immutable original letter');
        const history = await person.get(`/api/v1/me/applications/${persisted[0].id}`);
        expect(history.status).toBe(200);
        expect(history.body.data.jobSnapshot.description).toBe('Original public description');
        expect(history.body.data.cvId).toBe(own.id);
      } else {
        expect(applied.body.error.code).toBe('NOT_FOUND');
        expect(persisted).toHaveLength(0);
        expect(events).toHaveLength(0);
      }
      const stored = (await pool.query('SELECT hidden FROM jobs WHERE id=$1', [target.id])).rows[0];
      expect(stored.hidden).toBe(true);
      const audits = (
        await pool.query("SELECT action FROM audit_logs WHERE target_id=$1 AND action='job.hide'", [
          target.id,
        ])
      ).rows;
      expect(audits).toHaveLength(1);
    }
  });
  it('conflicts withdraw versus employer processing and redacts every employer list, detail and CV route', async () => {
    const person = await client('candidate', 'withdraw_race');
    const own = (await upload(person)).body.data;
    const contact = await phoneContact(person);
    const { profileRevision } = (await person.get('/api/v1/me/profile')).body.data;
    const candidateToken = (await person.get('/api/v1/auth/csrf')).body.data.token,
      employerToken = (await employer.get('/api/v1/auth/csrf')).body.data.token;
    for (let round = 0; round < 3; round++) {
      const target = (
        await mutate(employer, 'post', '/api/v1/employer/jobs', {
          title: `Private race ${run}-${round}`,
          description: 'Description',
          requirements: 'Requirements',
          categoryId,
          employmentType: 'full_time',
          workMode: 'remote',
          deadline: '2099-01-01',
          status: 'published',
        })
      ).body.data;
      const applied = await mutate(person, 'post', `/api/v1/jobs/${target.id}/applications`, {
        cvId: own.id,
        contact,
        reviewedCvId: own.id,
        profileRevision,
        coverLetter: 'Private cover letter',
      });
      expect(applied.status).toBe(201);
      const id = applied.body.data.id;
      const [withdrawn, processed] = await Promise.all([
        person
          .patch(`/api/v1/me/applications/${id}/withdraw`)
          .set('X-CSRF-Token', candidateToken)
          .send({ expectedStatus: 'submitted' }),
        employer
          .patch(`/api/v1/employer/applications/${id}/status`)
          .set('X-CSRF-Token', employerToken)
          .send({
            status: 'reviewing',
            expectedStatus: 'submitted',
            note: 'Private employer note',
          }),
      ]);
      expect([withdrawn.status, processed.status].sort()).toEqual([200, 409]);
      expect((withdrawn.status === 409 ? withdrawn : processed).body.error.code).toBe(
        'STATUS_CONFLICT',
      );
      const winner = withdrawn.status === 200 ? 'withdrawn' : 'reviewing';
      const events = (
        await pool.query(
          'SELECT from_status,to_status,note FROM application_events WHERE application_id=$1 ORDER BY created_at,id',
          [id],
        )
      ).rows;
      expect(events).toHaveLength(2);
      expect(events[1].from_status).toBe('submitted');
      expect(events[1].to_status).toBe(winner);
      const current = (await person.get(`/api/v1/me/applications/${id}`)).body.data;
      expect(current.status).toBe(winner);
      if (winner === 'reviewing')
        expect(
          (
            await mutate(person, 'patch', `/api/v1/me/applications/${id}/withdraw`, {
              expectedStatus: 'reviewing',
            })
          ).status,
        ).toBe(200);
      const detail = await employer.get(`/api/v1/employer/applications/${id}`);
      expect(detail.status).toBe(200);
      const metadata = detail.body.data;
      expect(metadata.status).toBe('withdrawn');
      expect(metadata.jobTitle).toBe(target.title);
      expect(metadata.companyName).toBe('Công ty Kiểm thử');
      expect(Object.keys(metadata).sort()).toEqual([
        'companyName',
        'createdAt',
        'id',
        'jobId',
        'jobTitle',
        'status',
        'updatedAt',
      ]);
      for (const query of [
        { pageSize: 50 },
        { jobId: target.id },
        { status: 'withdrawn' },
        { jobId: target.id, status: 'withdrawn', pageSize: 50 },
      ]) {
        const list = await employer.get('/api/v1/employer/applications').query(query);
        expect(list.status).toBe(200);
        expect(list.body.data.find((a) => a.id === id)).toEqual(metadata);
        const serialized = JSON.stringify(list.body.data.find((a) => a.id === id));
        for (const secret of [
          person.user.id,
          person.user.name,
          person.user.email,
          own.id,
          'Private cover letter',
          'Private employer note',
        ])
          expect(serialized).not.toContain(secret);
      }
      expect((await employer.get(`/api/v1/employer/applications/${id}/cv`)).status).toBe(404);
      expect((await otherEmployer.get(`/api/v1/employer/applications/${id}`)).status).toBe(404);
      expect((await otherEmployer.get(`/api/v1/employer/applications/${id}/cv`)).status).toBe(404);
      expect((await employer.get(`/api/v1/me/cvs/${own.id}/download`)).status).toBe(403);
      const ownHistory = await person.get(`/api/v1/me/applications/${id}`);
      expect(ownHistory.body.data.coverLetter).toBe('Private cover letter');
      expect(ownHistory.body.data.candidateSnapshot.email).toBe(person.user.email);
      expect(ownHistory.body.data.events.length).toBe(winner === 'withdrawn' ? 2 : 3);
      expect((await person.get(`/api/v1/me/cvs/${own.id}/download`)).status).toBe(200);
    }
  });
  it('limits CV uploads per account and rejects the eleventh upload in fifteen minutes', async () => {
    const person = await client('candidate', 'upload_limit');
    for (let count = 0; count < 10; count++) expect((await upload(person)).status).toBe(201);
    const before = await readdir(directory);
    const blocked = await upload(person);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(await readdir(directory)).toEqual(before);
    expect(
      Number(
        (await pool.query('SELECT count(*) total FROM cvs WHERE user_id=$1', [person.user.id]))
          .rows[0].total,
      ),
    ).toBe(10);
  });
  it('normalizes duplicate emails and saves the same job idempotently', async () => {
    const person = await client('candidate', 'idempotent');
    const guest = request.agent(app);
    const duplicate = await mutate(guest, 'post', '/api/v1/auth/register', {
      name: 'Duplicate account',
      email: ` ${person.user.email.toUpperCase()} `,
      password,
      role: 'candidate',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('ALREADY_EXISTS');
    const target = (
      await mutate(employer, 'post', '/api/v1/employer/jobs', {
        title: 'Saved job test',
        description: 'Description',
        requirements: 'Requirements',
        categoryId,
        employmentType: 'full_time',
        workMode: 'remote',
        deadline: '2099-01-01',
        status: 'published',
      })
    ).body.data;
    expect((await mutate(person, 'put', `/api/v1/me/saved-jobs/${target.id}`, {})).status).toBe(
      200,
    );
    expect((await mutate(person, 'put', `/api/v1/me/saved-jobs/${target.id}`, {})).status).toBe(
      200,
    );
    expect(
      Number(
        (
          await pool.query('SELECT count(*) total FROM saved_jobs WHERE user_id=$1 AND job_id=$2', [
            person.user.id,
            target.id,
          ])
        ).rows[0].total,
      ),
    ).toBe(1);
    expect((await mutate(person, 'delete', `/api/v1/me/saved-jobs/${target.id}`, {})).status).toBe(
      200,
    );
    expect((await mutate(person, 'delete', `/api/v1/me/saved-jobs/${target.id}`, {})).status).toBe(
      200,
    );
    expect(
      Number(
        (
          await pool.query('SELECT count(*) total FROM saved_jobs WHERE user_id=$1 AND job_id=$2', [
            person.user.id,
            target.id,
          ])
        ).rows[0].total,
      ),
    ).toBe(0);
  });
});
