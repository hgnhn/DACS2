import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { transaction } from './db.js';
import { company, verified, demo, limiter } from './identity.js';
import { fail, validId, parse, validateJob, isoDate, companyComplete } from './domain.js';

export async function settle(db, id, reference, amount, paid) {
  const ref = (await db.query('SELECT job_id FROM payment_orders WHERE id=$1', [id])).rows[0];
  if (!ref) fail(404, 'NOT_FOUND', 'Order unavailable');
  const job = (await db.query('SELECT * FROM jobs WHERE id=$1 FOR UPDATE', [ref.job_id])).rows[0];
  const order = (await db.query('SELECT * FROM payment_orders WHERE id=$1 FOR UPDATE', [id]))
    .rows[0];
  if (order.amount !== amount) fail(409, 'AMOUNT_MISMATCH', 'Incorrect amount');
  if (order.status !== 'pending') return order;
  if (!paid)
    return (
      await db.query("UPDATE payment_orders SET status='failed' WHERE id=$1 RETURNING *", [id])
    ).rows[0];
  if (job.hidden || job.status !== 'draft' || +job.updated_at !== +order.job_version)
    fail(409, 'ORDER_STALE', 'Draft changed. Create another order.');
  validateJob({ ...job, deadline: isoDate(job.deadline), status: 'published' });
  await db.query('INSERT INTO payment_transactions(reference,order_id,amount) VALUES($1,$2,$3)', [
    reference,
    id,
    amount,
  ]);
  await db.query(
    `UPDATE jobs SET status='published',published_at=now(),updated_at=now(),featured=$3,paid_until=now()+$2*interval '1 day',
 due_at=least((deadline+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh',now()+$2*interval '1 day') WHERE id=$1`,
    [job.id, order.days, order.plan === 'featured'],
  );
  await db.query(
    "INSERT INTO notifications(user_id,kind,ref) SELECT owner_id,'paid',$1 FROM companies WHERE id=$2",
    [job.id, job.company_id],
  );
  return (
    await db.query(
      "UPDATE payment_orders SET status='paid',paid_at=now() WHERE id=$1 RETURNING *",
      [id],
    )
  ).rows[0];
}
export function billingRoutes(api, { pool, mustRole, lockActor, success }) {
  const employer = mustRole('employer');
  api.get('/pricing-plans', async (req, res) =>
    success(res, (await pool.query('SELECT * FROM pricing_plans ORDER BY price')).rows),
  );
  api.get('/payment-orders', employer, async (req, res) =>
    success(
      res,
      (
        await pool.query(
          'SELECT o.*,j.title FROM payment_orders o JOIN jobs j ON j.id=o.job_id JOIN companies c ON c.id=j.company_id WHERE c.owner_id=$1 ORDER BY o.created_at DESC LIMIT 50',
          [req.user.id],
        )
      ).rows,
    ),
  );
  api.post('/payment-orders', employer, verified, limiter(60), async (req, res) => {
    const b = parse(z.object({ jobId: z.uuid(), plan: z.string().max(30) }).strict(), req.body);
    if (!demo) fail(503, 'PAYMENTS_DISABLED', 'Live gateway not configured');
    const order = await transaction(pool, async (db) => {
      await lockActor(db, req.user);
      const c = await company(db, req.user.id);
      if (!companyComplete(c)) fail(422, 'COMPANY_INCOMPLETE', 'Complete company details');
      const j = (
        await db.query(
          "SELECT * FROM jobs WHERE id=$1 AND company_id=$2 AND status='draft' AND NOT hidden FOR UPDATE",
          [b.jobId, c.id],
        )
      ).rows[0];
      if (!j) fail(404, 'NOT_FOUND', 'Draft unavailable');
      validateJob({ ...j, deadline: isoDate(j.deadline), status: 'published' });
      const plan = (await db.query('SELECT * FROM pricing_plans WHERE code=$1', [b.plan])).rows[0];
      if (!plan) fail(422, 'INVALID_PLAN', 'Unknown plan');
      const old = (
        await db.query("SELECT * FROM payment_orders WHERE job_id=$1 AND status='pending'", [j.id])
      ).rows[0];
      if (
        old &&
        old.plan === plan.code &&
        old.amount === plan.price &&
        +j.updated_at === +old.job_version
      )
        return old;
      if (old) await db.query("UPDATE payment_orders SET status='failed' WHERE id=$1", [old.id]);
      return (
        await db.query(
          'INSERT INTO payment_orders(job_id,plan,amount,days,job_version) SELECT id,$2,$3,$4,updated_at FROM jobs WHERE id=$1 RETURNING *',
          [j.id, plan.code, plan.price, plan.days],
        )
      ).rows[0];
    });
    success(res, order, undefined, 201);
  });
  // A local simulator, never a payment gateway callback. No client-provided price or transaction ID.
  api.post('/payment-orders/:id/simulate', employer, verified, async (req, res) => {
    if (!demo) fail(404, 'NOT_FOUND', 'Unavailable');
    const paid = parse(z.boolean(), req.body?.paid);
    success(
      res,
      await transaction(pool, async (db) => {
        await lockActor(db, req.user);
        const c = await company(db, req.user.id);
        const order = (
          await db.query(
            'SELECT o.* FROM payment_orders o JOIN jobs j ON j.id=o.job_id WHERE o.id=$1 AND j.company_id=$2',
            [validId(req.params.id), c.id],
          )
        ).rows[0];
        if (!order) fail(404, 'NOT_FOUND', 'Order unavailable');
        return settle(db, order.id, 'demo-' + randomUUID(), order.amount, paid);
      }),
    );
  });
}
