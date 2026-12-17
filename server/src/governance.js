import { z } from 'zod';
import argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { createInvite, sendInvite, verifyReviewer } from './adminAuth.js';
import { transaction } from './db.js';
import { fail, parse, validId } from './domain.js';
import { demo, verified, limiter } from './identity.js';

import { scope, eligible, independent, canHandle } from './casePolicy.js';
import { shiftRoutes } from './shifts.js';
import { recoveryReviewRoutes } from './recovery.js';
const caseScope = `FROM moderation_cases m LEFT JOIN cities city ON m.city_id=city.id JOIN admin_assignments a ON a.user_id=$1 AND ${canHandle}`;
const active = `u.status='active' AND u.role='admin' AND u.verified_at IS NOT NULL AND NOT EXISTS(SELECT FROM admin_mfa security WHERE security.user_id=u.id AND security.suspended)`;
const manager = (a) => a.duty === 'lead' && ['root', 'region'].includes(a.level);
const finance = (a) => a.level === 'root' || a.duty === 'finance';
const staff = `SELECT b.*,u.name,u.email,city.name_vi,u.verified_at IS NOT NULL AS activated, (f.enrolled_at IS NOT NULL AND NOT f.suspended) AS mfa,
 (SELECT count(*)::int FROM moderation_cases m WHERE m.assigned_to=b.user_id AND decision IS NULL) AS assigned,
 (SELECT count(*)::int FROM moderation_cases m WHERE m.assigned_to=b.user_id AND closed_at>now()-interval '7 days') AS resolved
 FROM admin_assignments b JOIN users u ON b.user_id=u.id LEFT JOIN cities city ON b.city_id=city.id LEFT JOIN admin_mfa f ON b.user_id=f.user_id
 JOIN admin_assignments a ON a.user_id=$1 WHERE a.level='root' OR b.user_id=a.user_id OR (a.level='region' AND a.duty='lead' AND city.region=a.region)`;
const editable = `b.level<>'root' AND ($2='root' OR ($2='region' AND b.level='city' AND EXISTS(SELECT FROM cities WHERE id=b.city_id AND region=$3)))`;
const duties = z.enum(['lead', 'verification', 'moderation', 'appeals', 'finance']);
function checkDuty(level, duty) {
  if (level === 'national' ? duty === 'lead' : ['finance', 'appeals'].includes(duty))
    fail(403, 'FORBIDDEN', 'Incompatible assignment');
}
export async function supervise(db) {
  await db.query(`UPDATE moderation_cases m SET assigned_to=NULL, level='region'
 WHERE decision IS NULL AND level='city' AND (created_at<now()-interval '24 hours' OR NOT EXISTS (SELECT FROM admin_assignments a JOIN users u ON u.id=a.user_id AND ${active} WHERE a.city_id=m.city_id AND ${eligible} AND ${independent}))`);
  await db.query(`UPDATE moderation_cases m SET assigned_to=NULL,level='root'
 WHERE decision IS NULL AND level='region' AND (created_at<now()-interval '48 hours' OR NOT EXISTS (SELECT FROM admin_assignments a JOIN users u ON u.id=a.user_id AND ${active} JOIN cities c ON a.region=c.region WHERE c.id=m.city_id AND ${eligible} AND ${independent}))`);
}
export async function openCase(db, user, kind, id, city, note) {
  const row = (
    await db.query(
      `INSERT INTO moderation_cases(kind,target_id,city_id) VALUES($1,$2,$3)
 ON CONFLICT(kind,target_id) WHERE decision IS NULL DO UPDATE SET target_id=excluded.target_id RETURNING id`,
      [kind, id, city],
    )
  ).rows[0];
  await db.query(
    "INSERT INTO moderation_events(case_id,actor_id,action,note) VALUES($1,$2,'report',$3)",
    [row.id, user, note],
  );
  return row;
}
export async function requestAccountChange(db, actor, id, status, note) {
  const u = (await db.query('SELECT role,status FROM users WHERE id=$1 FOR UPDATE', [id])).rows[0];
  if (!u) fail(404, 'NOT_FOUND', 'Account unavailable');
  if (u.role === 'admin') fail(403, 'ADMIN_PROTECTED', 'Cannot suspend administrators');
  if (u.status === status) fail(409, 'INVALID_TRANSITION', 'Account changed');
  if (!note?.trim()) fail(422, 'VALIDATION_ERROR', 'A reason is required');
  const row = (
    await db.query(
      "INSERT INTO moderation_cases(kind,target_id) VALUES('account',$1) ON CONFLICT DO NOTHING RETURNING id",
      [id],
    )
  ).rows[0];
  if (!row) fail(409, 'REVIEW_PENDING', 'Account already under review');
  await db.query(
    "INSERT INTO moderation_events(case_id,actor_id,action,note) VALUES($1,$2,'report',$3)",
    [row.id, actor, note],
  );
  await db.query("UPDATE moderation_cases SET level='root' WHERE id=$1", [row.id]);
  return row;
}
export async function closeCase(db, id, user, decision, note) {
  const m = (
    await db.query(
      'UPDATE moderation_cases SET decision=$2,assigned_to=$3,closed_at=now() WHERE id=$1 AND decision IS NULL RETURNING *',
      [id, decision, user],
    )
  ).rows[0];
  if (!m) fail(409, 'REPORT_HANDLED', 'Already handled');
  await db.query(
    'INSERT INTO moderation_events(case_id,actor_id,action,note) VALUES($1,$2,$3,$4)',
    [id, user, decision, note],
  );
  await db.query(
    `UPDATE job_reports SET status=$2,handled_by=$3,resolution_note=$4,handled_at=now() WHERE case_id=$1 AND status='pending'`,
    [id, decision === 'hide' ? 'job_hidden' : 'dismissed', user, note],
  );
  await db.query(
    `INSERT INTO notifications(user_id,kind,ref)
 SELECT reporter_id,'resolved',$1::uuid FROM job_reports WHERE case_id=$1
 UNION SELECT actor_id,'resolved',$1 FROM moderation_events WHERE action='report' AND case_id=$1
 UNION SELECT c.owner_id,'resolved',$1 FROM jobs j JOIN companies c ON c.id=j.company_id WHERE j.id=$2 AND $3='job'
 UNION SELECT user_id,'resolved',$1 FROM talent_listings WHERE id=$2 AND $3='talent'`,
    [id, m.target_id, m.kind],
  );
}
export function governanceRoutes(api, { pool, mustRole, mustAuth, success, lockActor, audit }) {
  api.use('/admin', mustRole('admin'), async (req, res, next) => {
    req.scope = (
      await pool.query('SELECT * FROM admin_assignments WHERE user_id=$1', [req.user.id])
    ).rows[0];
    if (!req.scope) fail(403, 'FORBIDDEN', 'No administrative assignment');
    next();
  });
  const execute = (req, fn) =>
    transaction(pool, async (db) => {
      await lockActor(db, req.user);
      const a = (
        await db.query('SELECT * FROM admin_assignments WHERE user_id=$1 FOR SHARE', [req.user.id])
      ).rows[0];
      if (!a) fail(403, 'FORBIDDEN', 'Assignment revoked');
      return fn(db, a);
    });
  shiftRoutes(api, { pool, execute, success, audit });
  api.get('/admin/assignments', async (req, res) => {
    success(
      res,
      (await pool.query(`${staff} ORDER BY b.level,b.backup,u.name`, [req.user.id])).rows,
    );
  });
  api.post('/admin/assignments', limiter(40, 3600000), async (req, res) => {
    const b = parse(
      z
        .object({
          email: z.email().max(254).toLowerCase(),
          name: z.string().trim().min(2).max(120),
          level: z.enum(['national', 'region', 'city']),
          duty: duties,
          backup: z.boolean().default(false),
          cityId: z.uuid().optional(),
          region: z.enum(['north', 'central', 'south']).optional(),
        })
        .strict(),
      req.body,
    );
    const invite = await execute(req, async (db, a) => {
      checkDuty(b.level, b.duty);
      const city =
        b.level === 'city'
          ? (await db.query('SELECT * FROM cities WHERE id=$1', [b.cityId])).rows[0]
          : null;
      if (
        !manager(a) ||
        (b.level === 'region' && !b.region) ||
        (b.level === 'city' && !city?.region) ||
        (a.level === 'region' && a.region !== city?.region)
      )
        fail(403, 'FORBIDDEN', 'Out of scope');
      const user = (
        await db.query(
          "INSERT INTO users(email,name,role,password_hash) VALUES($1,$2,'admin',$3) RETURNING id,email",
          [b.email, b.name, await argon2.hash(randomBytes(32))],
        )
      ).rows[0];
      await db.query(
        'INSERT INTO admin_assignments(user_id,level,duty,backup,city_id,region,appointed_by) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          user.id,
          b.level,
          b.duty,
          b.backup,
          city?.id,
          b.level === 'region' ? b.region : null,
          req.user.id,
        ],
      );
      await audit(db, req.user, 'admin.invite', 'user', user.id, {
        level: b.level,
        duty: b.duty,
        backup: b.backup,
      });
      return createInvite(db, user);
    });
    success(res, await sendInvite(invite), undefined, 201);
  });
  api.post('/admin/assignments/:id/invite', limiter(10, 3600000), async (req, res) => {
    const invite = await execute(req, async (db, a) => {
      if (!manager(a)) fail(403, 'FORBIDDEN', 'No team management');
      const user = (
        await db.query(
          `SELECT u.id,u.email FROM admin_assignments b JOIN users u ON b.user_id=u.id WHERE b.user_id=$1 AND ${editable} AND u.verified_at IS NULL AND u.status='active' FOR UPDATE OF u`,
          [validId(req.params.id), a.level, a.region],
        )
      ).rows[0];
      if (!user) fail(403, 'FORBIDDEN', 'Unavailable');
      await audit(db, req.user, 'admin.reinvite', 'user', user.id, {});
      return createInvite(db, user);
    });
    success(res, await sendInvite(invite));
  });
  api.patch('/admin/assignments/:id', async (req, res) => {
    const b = parse(z.object({ duty: duties, backup: z.boolean() }).strict(), req.body);
    success(
      res,
      await execute(req, async (db, a) => {
        if (!manager(a)) fail(403, 'FORBIDDEN', 'No team management');
        const id = validId(req.params.id);
        const existing = (
          await db.query(
            `SELECT b.* FROM admin_assignments b JOIN users u ON b.user_id=u.id WHERE b.user_id=$1 AND ${editable} FOR UPDATE OF u,b`,
            [id, a.level, a.region],
          )
        ).rows[0];
        if (!existing) fail(403, 'FORBIDDEN', 'Out of scope');
        checkDuty(existing.level, b.duty);
        await db.query('UPDATE admin_assignments SET duty=$2,backup=$3 WHERE user_id=$1', [
          id,
          b.duty,
          b.backup,
        ]);
        if (b.duty !== existing.duty) {
          await db.query(
            'UPDATE admin_shifts SET cancelled_at=now() WHERE user_id=$1 AND ends_at>now() AND cancelled_at IS NULL',
            [id],
          );
          await db.query('UPDATE users SET auth_version=auth_version+1 WHERE id=$1', [id]);
          await db.query(
            'UPDATE moderation_cases SET assigned_to=NULL WHERE assigned_to=$1 AND decision IS NULL',
            [id],
          );
          await db.query(
            "UPDATE finance_reviews SET decision='reject',decided_at=now(),reviewer=$2 WHERE requester=$1 AND decision IS NULL",
            [id, req.user.id],
          );
        }
        await audit(db, req.user, 'admin.permissions', 'user', id, { from: existing.duty, ...b });
        return { id };
      }),
    );
  });
  api.delete('/admin/assignments/:id', async (req, res) => {
    success(
      res,
      await execute(req, async (db, a) => {
        const target = validId(req.params.id);
        if (!manager(a)) fail(403, 'FORBIDDEN', 'No team management');
        const removed = await db.query(
          `DELETE FROM admin_assignments b WHERE user_id=$1 AND ${editable}`,
          [target, a.level, a.region],
        );
        if (!removed.rowCount) fail(403, 'FORBIDDEN', 'Out of scope');
        await db.query(
          "UPDATE users SET status='blocked',auth_version=auth_version+1 WHERE id=$1",
          [target],
        );
        await db.query(
          'UPDATE moderation_cases SET assigned_to=NULL WHERE assigned_to=$1 AND decision IS NULL',
          [target],
        );
        await db.query(
          'UPDATE admin_shifts SET cancelled_at=now() WHERE user_id=$1 AND ends_at>now() AND cancelled_at IS NULL',
          [target],
        );
        await db.query('DELETE FROM admin_invites WHERE user_id=$1', [target]);
        await db.query('DELETE FROM admin_mfa WHERE user_id=$1', [target]);
        await db.query(
          "UPDATE finance_reviews SET decision='reject',decided_at=now(),reviewer=$2 WHERE requester=$1 AND decision IS NULL",
          [target, req.user.id],
        );
        await audit(db, req.user, 'admin.revoke', 'user', target, {});
        return { revoked: true };
      }),
    );
  });
  api.post(
    '/employer/verification',
    mustRole('employer'),
    verified,
    limiter(5),
    async (req, res) => {
      const b = parse(
        z.object({ cityId: z.uuid(), registration: z.string().trim().min(5).max(70) }),
        req.body,
      );
      success(
        res,
        await transaction(pool, async (db) => {
          await lockActor(db, req.user);
          const c = (
            await db.query(
              `UPDATE companies SET verification='pending',city_id=$2,registration=$3 WHERE owner_id=$1 AND verification IN ('none','rejected') AND phone<>'' AND contact_email<>'' RETURNING id`,
              [req.user.id, b.cityId, b.registration],
            )
          ).rows[0];
          if (!c) fail(409, 'COMPANY_INCOMPLETE', 'Check company status or contact details');
          return openCase(db, req.user.id, 'company', c.id, b.cityId, b.registration);
        }),
      );
    },
  );
  api.get('/admin/overview', async (req, res) => {
    const stats = (
      await pool.query(
        `SELECT count(*) FILTER(WHERE decision IS NULL)::int pending,
 count(*) FILTER(WHERE decision IS NULL AND m.created_at<now()-interval '24 hours')::int overdue,
 count(*) FILTER(WHERE closed_at>now()-interval '7 days')::int resolved,
 round(avg(extract(epoch FROM closed_at-m.created_at)/3600) FILTER(WHERE closed_at>now()-interval '7 days'),1) hours
 ${caseScope}`,
        [req.user.id],
      )
    ).rows[0];
    if (manager(req.scope)) {
      stats.regions = (
        await pool.query(
          `SELECT coalesce(city.region,'other') AS region,
        count(*) FILTER(WHERE m.created_at>now()-interval '7 days')::int AS incoming,
        count(*) FILTER(WHERE m.decision IS NULL AND m.created_at<now()-interval '24 hours')::int AS late,
        count(*) FILTER(WHERE EXISTS (SELECT FROM moderation_events e WHERE e.case_id=m.id AND e.action='route' AND e.created_at>now()-interval '7 days'))::int AS escalated,
        round((percentile_cont(.5) WITHIN GROUP (ORDER BY extract(epoch FROM m.closed_at-m.created_at)/3600)
        FILTER(WHERE m.closed_at>now()-interval '7 days'))::numeric,1) AS median
        ${caseScope} GROUP BY city.region ORDER BY city.region`,
          [req.user.id],
        )
      ).rows;
    }
    // Compute coverage within the requester's territory. Never include
    // staff names or details of cases escalated out of their scope.
    if (manager(req.scope)) {
      stats.coverage = (
        await pool.query(
          `SELECT city.id,city.name_vi,city.name_en,city.region,
        count(DISTINCT staff.user_id) FILTER(WHERE staff.level='city')::int AS local,
        count(DISTINCT staff.user_id) FILTER(WHERE staff.level='region')::int AS regional
        FROM cities city JOIN admin_assignments a ON a.user_id=$1 AND ${scope}
        LEFT JOIN (SELECT s.* FROM admin_assignments s JOIN users u ON s.user_id=u.id
          WHERE ${active}) staff
        ON staff.city_id=city.id OR staff.region=city.region
        GROUP BY city.id ORDER BY city.region,city.name_vi`,
          [req.user.id],
        )
      ).rows;
    }
    if (req.scope.level === 'root') {
      stats.worker = (
        await pool.query(
          "SELECT count(*)::int tasks,count(*) FILTER(WHERE attempts>=5)::int failed,(SELECT EXISTS(SELECT FROM match_results WHERE details->>'engine'='e5')) ai FROM background_tasks",
        )
      ).rows[0];
    }
    success(res, stats);
  });
  api.get('/admin/moderation-cases', async (req, res) => {
    const rows = await pool.query(
      `SELECT m.*,city.name_vi,CASE WHEN m.kind='account' THEN (SELECT status FROM users WHERE id=m.target_id) END AS account_status, EXISTS(SELECT FROM appeals WHERE case_id=m.id) AS appealed,
 CASE WHEN m.kind='certificate' THEN (SELECT concat_ws(' · ',name,issuer,issued,expires) FROM certificates WHERE id=m.target_id) WHEN m.kind='job' THEN concat_ws(' · ',j.description,j.requirements) WHEN m.kind='talent' THEN (SELECT array_to_string(p.skills,', ') FROM talent_listings l JOIN candidate_profiles p ON p.user_id=l.user_id WHERE l.id=m.target_id) WHEN m.kind='invitation' THEN (SELECT j2.title FROM invitations i JOIN jobs j2 ON j2.id=i.job_id WHERE i.id=m.target_id) END content,
 coalesce(j.title,c.name,CASE WHEN m.kind='account' THEN (SELECT name||' · '||email FROM users WHERE id=m.target_id) END,'#'||left(m.target_id::text,8)) title,c.contact_email,c.phone,c.registration,
 (SELECT json_agg(json_build_object('action',action,'note',note,'date',created_at) ORDER BY created_at) FROM moderation_events e WHERE e.case_id=m.id) events,
 (SELECT json_agg(json_build_object('reason',reason,'description',description)) FROM job_reports r WHERE r.case_id=m.id) reports
 ${caseScope} LEFT JOIN jobs j ON m.kind='job' AND j.id=m.target_id LEFT JOIN companies c ON m.kind='company' AND c.id=m.target_id
 WHERE (($5::uuid IS NULL AND (m.decision IS NOT NULL)=$2) OR m.id=$5)
 AND (NOT $4::boolean OR m.assigned_to=$1) ORDER BY m.created_at LIMIT 100 OFFSET $3`,
      [
        req.user.id,
        req.query.closed === '1',
        parse(z.coerce.number().int().min(0).max(10000).default(0), req.query.offset),
        req.query.mine === '1',
        req.query.caseId ? validId(req.query.caseId) : null,
      ],
    );
    success(res, rows.rows);
  });
  api.get('/admin/moderation-cases/:id/evidence', async (req, res) => {
    const item = (
      await pool.query(
        `SELECT d.content,d.mime ${caseScope} JOIN certificates d ON d.id=m.target_id
      WHERE m.id=$2 AND m.kind='certificate' AND m.decision IS NULL AND m.assigned_to=$1`,
        [req.user.id, validId(req.params.id)],
      )
    ).rows[0];
    if (!item) fail(404, 'NOT_FOUND', 'Evidence unavailable');
    await audit(pool, req.user, 'evidence.view', 'case', req.params.id, {});
    res
      .type(item.mime)
      .set(
        'Content-Disposition',
        'attachment; filename="evidence.' +
          (item.mime === 'application/pdf' ? 'pdf' : item.mime === 'image/png' ? 'png' : 'jpg') +
          '"',
      )
      .send(item.content);
  });
  api.patch('/admin/moderation-cases/:id', async (req, res) => {
    const { action, note } = parse(
      z.object({
        action: z.enum([
          'claim',
          'escalate',
          'hide',
          'dismiss',
          'approve',
          'reject',
          'restore',
          'request_block',
        ]),
        note: z.string().trim().max(2000).default(''),
      }),
      req.body,
    );
    const id = validId(req.params.id);
    success(
      res,
      await execute(req, async (db, a) => {
        const m = (
          await db.query(`SELECT m.* ${caseScope} WHERE m.id=$2 FOR UPDATE OF m`, [req.user.id, id])
        ).rows[0];
        if (!m) fail(403, 'FORBIDDEN', 'Out of scope');
        if (m.decision || (m.assigned_to && m.assigned_to !== req.user.id))
          fail(409, 'REPORT_HANDLED', 'Already handled');
        if (action !== 'claim' && !note) fail(422, 'VALIDATION_ERROR', 'Add a reason');
        if (action === 'claim' || action === 'escalate') {
          if (action === 'escalate' && (a.level === 'root' || m.level === 'root'))
            fail(409, 'INVALID_TRANSITION', 'Already at root');
          if (action === 'claim')
            await db.query(
              `UPDATE moderation_cases SET assigned_to=$2,shift_id=(SELECT id FROM admin_shifts WHERE user_id=$2 AND cancelled_at IS NULL AND starts_at<=now() AND ends_at>now() LIMIT 1) WHERE id=$1`,
              [id, req.user.id],
            );
          else
            await db.query('UPDATE moderation_cases SET level=$2,assigned_to=NULL WHERE id=$1', [
              id,
              a.level === 'city' ? 'region' : 'root',
            ]);
          await db.query(
            'INSERT INTO moderation_events(case_id,actor_id,action,note) VALUES($1,$2,$3,$4)',
            [id, req.user.id, action, note],
          );
        } else {
          if (m.kind === 'job' && action === 'dismiss')
            await db.query(
              "UPDATE jobs SET hidden=false,hidden_reason='' WHERE id=$1 AND hidden_reason LIKE '%Advance payment review'",
              [m.target_id],
            );
          if (m.kind === 'certificate') {
            if (m.assigned_to !== req.user.id) fail(403, 'FORBIDDEN', 'Claim the case first');
            if (!['approve', 'reject'].includes(action))
              fail(422, 'INVALID_TRANSITION', 'Choose a verification decision');
            await db.query(
              `WITH changed AS (UPDATE certificates SET status=$2 WHERE id=$1 RETURNING user_id)
 INSERT INTO background_tasks(kind,ref) SELECT 'profile',user_id FROM changed
 ON CONFLICT(kind,ref) DO UPDATE SET attempts=0,available_at=now()`,
              [m.target_id, action === 'approve' ? 'verified' : 'rejected'],
            );
          } else if (m.kind === 'company') {
            if (!['approve', 'reject'].includes(action))
              fail(422, 'INVALID_TRANSITION', 'Choose verification decision');
            await db.query('UPDATE companies SET verification=$2 WHERE id=$1', [
              m.target_id,
              action === 'approve' ? 'verified' : 'rejected',
            ]);
          } else if (action === 'request_block' && m.kind !== 'account') {
            const target = (
              await db.query(
                `SELECT owner_id id FROM companies WHERE id=(SELECT company_id FROM jobs WHERE id=$1 OR id=(SELECT job_id FROM invitations WHERE id=$1) LIMIT 1) UNION SELECT user_id FROM talent_listings WHERE id=$1`,
                [m.target_id],
              )
            ).rows[0];
            if (!target) fail(404, 'NOT_FOUND', 'Account not found');
            await requestAccountChange(db, req.user.id, target.id, 'blocked', note);
          } else if (action === 'hide' || action === 'restore') {
            const hide = action === 'hide';
            if (m.kind === 'job')
              await db.query('UPDATE jobs SET hidden=$2,hidden_reason=$3 WHERE id=$1', [
                m.target_id,
                hide,
                hide ? note : '',
              ]);
            else if (m.kind === 'talent')
              await db.query('UPDATE talent_listings SET status=$2 WHERE id=$1', [
                m.target_id,
                hide ? 'hidden' : 'paused',
              ]);
            else if (m.kind === 'invitation')
              await db.query(
                "UPDATE invitations SET status='expired' WHERE id=$1 AND status='pending'",
                [m.target_id],
              );
            else if (m.kind === 'account' && a.level === 'root') {
              const changed = await db.query(
                "UPDATE users SET status=$2,auth_version=auth_version+1,updated_at=now() WHERE id=$1 AND role<>'admin' AND status<>$2",
                [m.target_id, hide ? 'blocked' : 'active'],
              );
              if (!changed.rowCount) fail(409, 'INVALID_TRANSITION', 'Invalid account decision');
              await audit(db, req.user, hide ? 'user.block' : 'user.unblock', 'user', m.target_id, {
                caseId: id,
              });
            } else fail(403, 'FORBIDDEN', 'Out of scope');
          } else if (action !== 'dismiss') fail(422, 'INVALID_TRANSITION', 'Invalid decision');
          await closeCase(db, id, req.user.id, action, note);
        }
        await audit(db, req.user, 'case.' + action, 'case', id, { note });
        return { id, action };
      }),
    );
  });
  api.post('/me/appeals/:id', mustAuth, limiter(10), async (req, res) => {
    const note = parse(z.string().trim().min(3).max(2000), req.body?.reason);
    success(
      res,
      await transaction(pool, async (db) => {
        const m = (
          await db.query(
            `SELECT m.*,a.level reviewer FROM moderation_cases m LEFT JOIN admin_assignments a ON a.user_id=m.assigned_to WHERE m.id=$1 AND m.decision IS NOT NULL AND m.assigned_to<>$2 AND EXISTS(SELECT FROM notifications WHERE user_id=$2 AND kind='resolved' AND ref=m.id) FOR UPDATE OF m`,
            [validId(req.params.id), req.user.id],
          )
        ).rows[0];
        if (!m || m.reviewer === 'root') fail(409, 'INVALID_TRANSITION', 'No higher reviewer');
        await db.query('INSERT INTO appeals(case_id,author,reason) VALUES($1,$2,$3)', [
          m.id,
          req.user.id,
          note,
        ]);
        await db.query(
          'UPDATE moderation_cases SET decision=NULL,closed_at=NULL,assigned_to=NULL,level=$2,created_at=now() WHERE id=$1',
          [m.id, m.reviewer === 'city' ? 'region' : 'root'],
        );
        await db.query(
          "INSERT INTO moderation_events(case_id,actor_id,action,note) VALUES($1,$2,'appeal',$3)",
          [m.id, req.user.id, note],
        );
        return { id: m.id };
      }),
    );
  });
  api.get('/admin/revenue', async (req, res) => {
    if (!finance(req.scope)) fail(403, 'FORBIDDEN', 'Finance team only');
    const summary = (
      await pool.query(
        'SELECT coalesce(sum(amount),0) total,count(*) transactions FROM payment_transactions',
      )
    ).rows[0];
    summary.pending = (
      await pool.query(
        `SELECT f.*,u.name FROM finance_reviews f JOIN users u ON u.id=f.requester WHERE decision IS NULL ORDER BY f.created_at`,
      )
    ).rows;
    summary.orders = (
      await pool.query(
        `SELECT o.id,j.title,o.amount,o.paid_at FROM payment_orders o JOIN jobs j ON o.job_id=j.id WHERE o.status='paid' ORDER BY o.paid_at DESC LIMIT 30`,
      )
    ).rows;
    success(res, summary);
  });
  const propose = (kind) => async (req, res) => {
    const review = await execute(req, async (db, a) => {
      if (!finance(a)) fail(403, 'FORBIDDEN', 'Finance team only');
      const refund = kind === 'refund';
      if (refund && !demo) fail(503, 'PAYMENTS_DISABLED', 'Only sandbox');
      const target = refund ? validId(req.params.id) : req.params.code;
      const record = (
        await db.query(
          refund
            ? "SELECT amount FROM payment_orders WHERE id=$1 AND status='paid' FOR UPDATE"
            : 'SELECT price FROM pricing_plans WHERE code=$1 FOR UPDATE',
          [target],
        )
      ).rows[0];
      if (!record) fail(409, 'INVALID_TRANSITION', 'Order or plan unavailable');
      const amount = refund
        ? record.amount
        : parse(z.number().int().min(1000).max(100000000), req.body?.price);
      const row = (
        await db.query(
          'INSERT INTO finance_reviews(requester,kind,target,amount) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id',
          [req.user.id, kind, target, amount],
        )
      ).rows[0];
      if (!row) fail(409, 'REVIEW_PENDING', 'Already pending');
      await audit(db, req.user, 'finance.request', 'review', row.id, { kind, target, amount });
      return row;
    });
    success(res, review, undefined, 202);
  };
  api.patch('/admin/pricing/:code', propose('pricing'));
  api.post('/admin/refunds/:id', propose('refund'));
  // All unscoped legacy endpoints below this guard are reserved for national administrators.
  api.use('/admin', (req, res, next) => {
    if (req.scope.level !== 'root') fail(403, 'FORBIDDEN', 'Root only');
    next();
  });
  recoveryReviewRoutes(api, { pool, execute, success, audit, verifyReviewer });
  api.get('/admin/audit', async (req, res) => {
    success(
      res,
      (
        await pool.query(
          `SELECT l.action,l.target_type,l.target_id,l.created_at,u.name,u.email FROM audit_logs l JOIN users u ON u.id=l.actor_id ORDER BY l.created_at DESC LIMIT 100`,
        )
      ).rows,
    );
  });
  api.patch('/admin/finance-reviews/:id', async (req, res) => {
    const decision = parse(z.enum(['approve', 'reject']), req.body?.decision);
    success(
      res,
      await execute(req, async (db, a) => {
        if (a.level !== 'root') fail(403, 'FORBIDDEN', 'Root only');
        const item = (
          await db.query(
            'SELECT * FROM finance_reviews WHERE id=$1 AND decision IS NULL FOR UPDATE',
            [validId(req.params.id)],
          )
        ).rows[0];
        if (!item) fail(409, 'REPORT_HANDLED', 'Already reviewed');
        if (item.requester === req.user.id)
          fail(403, 'SELF_APPROVAL', 'Another reviewer is required');
        if (decision === 'approve') {
          if (item.kind === 'pricing') {
            const changed = await db.query('UPDATE pricing_plans SET price=$2 WHERE code=$1', [
              item.target,
              item.amount,
            ]);
            if (!changed.rowCount) fail(409, 'INVALID_TRANSITION', 'Missing plan');
          } else {
            if (!demo) fail(503, 'PAYMENTS_DISABLED', 'Only sandbox');
            const o = (
              await db.query(
                "UPDATE payment_orders SET status='refunded' WHERE id=$1 AND status='paid' AND amount=$2 RETURNING *",
                [item.target, item.amount],
              )
            ).rows[0];
            if (!o) fail(409, 'INVALID_TRANSITION', 'Not paid');
            await db.query("UPDATE jobs SET status='closed' WHERE id=$1", [o.job_id]);
            await db.query(
              'INSERT INTO payment_transactions(reference,order_id,amount) VALUES($1,$2,$3)',
              ['refund-' + o.id, o.id, -o.amount],
            );
          }
        }
        await db.query(
          'UPDATE finance_reviews SET decision=$2,reviewer=$3,decided_at=now() WHERE id=$1',
          [item.id, decision, req.user.id],
        );
        await audit(db, req.user, 'finance.' + decision, 'review', item.id, {
          kind: item.kind,
          target: item.target,
          amount: item.amount,
        });
        return { decision };
      }),
    );
  });
}
