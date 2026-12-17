import { canHandle } from './casePolicy.js';
import { z } from 'zod';
import { parse, validId, fail } from './domain.js';
import { limiter } from './identity.js';
import { transaction } from './db.js';

const supervisor = (a) => a.level === 'root' || (a.level === 'region' && a.duty === 'lead');
const scheduleLock = 'SELECT pg_advisory_xact_lock(51311402)';
const visible = `(b.user_id=$1 OR $2='root' OR ($2='region' AND $3='lead' AND b.level='city' AND c.region=$4))`;
const roster = `FROM admin_assignments b LEFT JOIN cities c ON c.id=b.city_id JOIN users u ON u.id=b.user_id`;
const working = `s.cancelled_at IS NULL AND s.starts_at<=now() AND s.ends_at>now()`;
const assignable = `u.role='admin' AND u.status='active' AND u.verified_at IS NOT NULL AND NOT f.suspended AND a.duty<>'finance'`;
const args = (user, a) => [user.id, a.level, a.duty, a.region];

// All dispatchers and roster writes share one database lock. Lock only open
// cases being considered and skip ones that are currently being decided.
export async function dispatch(pool) {
  return transaction(pool, async (db) => {
    await db.query(scheduleLock);
    await db.query(`WITH released AS (
    UPDATE moderation_cases m SET assigned_to=NULL
    WHERE m.decision IS NULL AND m.shift_id IS NOT NULL AND NOT EXISTS (
     SELECT FROM admin_shifts s JOIN admin_assignments a ON a.user_id=s.user_id
      JOIN admin_mfa f ON f.user_id=s.user_id JOIN users u ON u.id=s.user_id
      WHERE s.id=m.shift_id AND s.user_id=m.assigned_to AND ${working} AND ${assignable})
    RETURNING m.id)
    INSERT INTO moderation_events(case_id,action) SELECT id,'handover' FROM released`);
    const people = (
      await db.query(`SELECT s.id,s.user_id,s.capacity,a.backup,a.level,a.duty,
    (SELECT count(*)::int FROM moderation_cases m WHERE m.decision IS NULL AND m.assigned_to=s.user_id) AS load
    FROM admin_shifts s JOIN admin_assignments a ON a.user_id=s.user_id JOIN users u ON u.id=s.user_id
    JOIN admin_mfa f ON f.user_id=s.user_id WHERE ${working} AND ${assignable}
    ORDER BY s.id FOR SHARE OF a,f`)
    ).rows;
    const byId = new Map(people.filter((p) => p.load < p.capacity).map((p) => [p.user_id, p]));
    if (!byId.size) return 0;
    const choices = (
      await db.query(
        `SELECT a.user_id, item.id
    FROM admin_assignments a CROSS JOIN LATERAL (
     SELECT m.id,m.created_at FROM moderation_cases m LEFT JOIN cities city ON city.id=m.city_id
     WHERE m.decision IS NULL AND m.assigned_to IS NULL AND ${canHandle}
     ORDER BY m.created_at,m.id LIMIT 200 FOR UPDATE OF m SKIP LOCKED
    ) item WHERE a.user_id=ANY($1::uuid[]) ORDER BY item.created_at,item.id,a.user_id`,
        [[...byId.keys()]],
      )
    ).rows;
    const tier = { city: 0, region: 1, national: 2, root: 3 };
    const rank = (x, y) =>
      tier[x.level] - tier[y.level] ||
      Number(x.backup) - Number(y.backup) ||
      x.load - y.load ||
      Number(x.duty === 'lead') - Number(y.duty === 'lead');
    const queue = new Map(),
      work = [];
    for (const row of choices) {
      if (!queue.has(row.id)) queue.set(row.id, []);
      queue.get(row.id).push(byId.get(row.user_id));
    }
    for (const [id, options] of queue) {
      const person = options.filter((p) => p.load < p.capacity).sort(rank)[0];
      if (!person) continue;
      person.load++;
      work.push({ id, agent: person.user_id, shift: person.id });
      if (work.length >= 200) break;
    }
    if (!work.length) return 0;
    const result = await db.query(
      `WITH assigned AS (
     UPDATE moderation_cases m SET assigned_to=w.agent,shift_id=w.shift
     FROM jsonb_to_recordset($1::jsonb) w(id uuid,agent uuid,shift uuid)
     WHERE m.id=w.id AND m.assigned_to IS NULL AND m.decision IS NULL
     RETURNING m.id,m.assigned_to
    ), logged AS (
     INSERT INTO moderation_events(case_id,actor_id,action) SELECT id,assigned_to,'auto_assign' FROM assigned)
    INSERT INTO notifications(user_id,kind,ref) SELECT assigned_to,'case_assigned',id FROM assigned`,
      [JSON.stringify(work)],
    );
    return result.rowCount;
  });
}

export function shiftRoutes(api, { pool, execute, success, audit }) {
  api.get('/admin/shifts', async (req, res) => {
    const shifts = await pool.query(
      `SELECT s.id,s.user_id,s.starts_at,s.ends_at,s.capacity,u.name,b.duty,b.backup,b.level, (s.starts_at<=now()) AS running,
  (SELECT count(*)::int FROM moderation_cases m WHERE m.shift_id=s.id AND m.decision IS NULL) AS assigned
  ${roster} JOIN admin_shifts s ON s.user_id=b.user_id
  WHERE ${visible} AND s.cancelled_at IS NULL AND s.ends_at>now() AND u.status='active'
  ORDER BY s.starts_at,u.name`,
      args(req.user, req.scope),
    );
    success(res, shifts.rows);
  });
  api.post('/admin/shifts', limiter(120, 3600000), async (req, res) => {
    const b = parse(
      z
        .object({
          userId: z.uuid(),
          start: z.iso.datetime({ offset: true }),
          end: z.iso.datetime({ offset: true }),
          capacity: z.number().int().min(1).max(100),
          weeks: z.number().int().min(1).max(8).default(1),
        })
        .strict(),
      req.body,
    );
    const start = Date.parse(b.start),
      end = Date.parse(b.end);
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end <= Date.now() ||
      start >= end ||
      end - start > 86400000 ||
      start > Date.now() + 180 * 86400000
    )
      fail(422, 'SHIFT_TIME', 'Invalid shift times');
    const ids = await execute(req, async (db, a) => {
      if (!supervisor(a)) fail(403, 'FORBIDDEN', 'Not a scheduler');
      await db.query(scheduleLock);
      const target = (
        await db.query(
          `SELECT b.user_id ${roster}
       WHERE ${visible} AND b.user_id=$5 AND b.duty<>'finance' AND u.verified_at IS NOT NULL AND u.status='active' FOR SHARE OF b`,
          [...args(req.user, a), b.userId],
        )
      ).rows[0];
      if (!target) fail(403, 'FORBIDDEN', 'Outside roster');
      const inserted = [];
      for (let i = 0; i < b.weeks; i++) {
        const times = [b.userId, new Date(start + i * 604800000), new Date(end + i * 604800000)];
        if (
          (
            await db.query(
              'SELECT 1 FROM admin_shifts WHERE user_id=$1 AND cancelled_at IS NULL AND starts_at<$3 AND ends_at>$2',
              times,
            )
          ).rowCount
        )
          fail(409, 'SHIFT_OVERLAP', 'Overlapping shift');
        const row = (
          await db.query(
            'INSERT INTO admin_shifts(user_id,starts_at,ends_at,capacity,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id',
            [...times, b.capacity, req.user.id],
          )
        ).rows[0];
        inserted.push(row.id);
        await audit(db, req.user, 'shift.schedule', 'shift', row.id, {
          userId: b.userId,
          start: times[1],
          end: times[2],
          capacity: b.capacity,
        });
      }
      await db.query("INSERT INTO notifications(user_id,kind,ref) VALUES($1,'shift_changed',$2)", [
        b.userId,
        inserted[0],
      ]);
      return inserted;
    });
    success(res, ids, undefined, 201);
  });
  api.delete('/admin/shifts/:id', async (req, res) => {
    success(
      res,
      await execute(req, async (db, a) => {
        if (!supervisor(a)) fail(403, 'FORBIDDEN', 'Not a scheduler');
        await db.query(scheduleLock);
        const shift = (
          await db.query(
            `UPDATE admin_shifts s SET cancelled_at=now() ${roster}
     WHERE ${visible} AND s.user_id=b.user_id AND s.id=$5 AND s.cancelled_at IS NULL AND s.ends_at>now() RETURNING s.id,s.user_id`,
            [...args(req.user, a), validId(req.params.id)],
          )
        ).rows[0];
        if (!shift) fail(404, 'NOT_FOUND', 'Shift not found');
        await db.query(
          `WITH released AS (UPDATE moderation_cases SET assigned_to=NULL WHERE shift_id=$1 AND decision IS NULL RETURNING id)
      INSERT INTO moderation_events(case_id,actor_id,action) SELECT id,$2,'handover' FROM released`,
          [shift.id, req.user.id],
        );
        await db.query(
          "INSERT INTO notifications(user_id,kind,ref) VALUES($1,'shift_changed',$2)",
          [shift.user_id, shift.id],
        );
        await audit(db, req.user, 'shift.cancel', 'shift', shift.id, { userId: shift.user_id });
        return { cancelled: true };
      }),
    );
  });
}
