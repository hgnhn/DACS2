import { randomInt, createHmac, timingSafeEqual } from 'node:crypto';
import { createTransport } from 'nodemailer';
import { z } from 'zod';
import { config } from './config.js';
import { transaction } from './db.js';
import { fail, parse, validId } from './domain.js';
import { demo, checkMailConfig, limiter } from './identity.js';

const simulation = demo && !process.env.SMTP_URL && !process.env.MAIL_FROM;
const current = `state IN ('email','pending','approved') AND expires_at>now()`;
const hash = (r, code) =>
  createHmac('sha256', config.sessionSecret)
    .update(['admin-recovery', r.id, r.state, r.version, code].join(':'))
    .digest('hex');
const invalid = () => fail(409, 'RECOVERY_STALE', 'Recovery request unavailable');
async function mail(email, code, approved, notice) {
  if (simulation) return;
  await createTransport({
    url: process.env.SMTP_URL,
    requireTLS: true,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 15000,
  }).sendMail({
    from: process.env.MAIL_FROM,
    to: email,
    subject: 'Khôi phục xác thực quản trị JobRadius',
    text:
      notice ||
      (approved
        ? 'Yêu cầu đã được duyệt. Mã liên kết lại ứng dụng'
        : 'Mã xác nhận yêu cầu khôi phục') +
        ' JobRadius của bạn là ' +
        code +
        '. Mã có hiệu lực 5 phút. Không chia sẻ với bất kỳ ai. Nếu bạn không yêu cầu, hãy liên hệ ngay với quản trị viên tối cao.',
  });
}
export async function recoveryState(pool, p) {
  const row = (
    await pool.query(
      `SELECT state,expires_at FROM admin_recoveries WHERE user_id=$1 AND version=$2 AND ${current} AND demo=$3`,
      [p.id, p.version, simulation],
    )
  ).rows[0];
  return row || null;
}
export function recoveryRoutes(api, { pool, pending, success, limit, save, audit, newSecret }) {
  const owner = async (db, p) => {
    const u = (
      await db.query(
        `SELECT u.id,u.email FROM users u JOIN admin_assignments a ON a.user_id=u.id JOIN admin_mfa f ON f.user_id=u.id
    WHERE u.id=$1 AND u.auth_version=$2 AND u.status='active' AND u.role='admin' AND u.verified_at IS NOT NULL FOR NO KEY UPDATE OF u`,
        [p.id, p.version],
      )
    ).rows[0];
    if (!u || p.setup || p.until <= Date.now()) fail(401, 'MFA_EXPIRED', 'Please sign in again');
    return u;
  };
  api.post('/auth/admin-recovery/send', limit(20), async (req, res) => {
    const p = pending(req);
    checkMailConfig();
    const code = String(randomInt(10000000, 100000000));
    const ticket = await transaction(pool, async (db) => {
      const u = await owner(db, p);
      await db.query(
        `UPDATE admin_recoveries SET state='cancelled',challenge=NULL WHERE user_id=$1 AND state IN ('email','pending','approved') AND (version<>$2 OR expires_at<=now() OR demo<>$3)`,
        [u.id, p.version, simulation],
      );
      let r = (
        await db.query(
          `SELECT *,sent_at>now()-interval '60 seconds' cooling FROM admin_recoveries WHERE user_id=$1 AND ${current} FOR UPDATE`,
          [u.id],
        )
      ).rows[0];
      if (r?.state === 'pending') invalid();
      if (r?.cooling || r?.sends >= 5)
        fail(429, 'RATE_LIMITED', 'Wait before requesting more codes');
      if (!r) {
        const recent = await db.query(
          "SELECT 1 FROM admin_recoveries WHERE user_id=$1 AND created_at>now()-interval '1 hour' LIMIT 3",
          [u.id],
        );
        if (recent.rowCount >= 3) fail(429, 'RATE_LIMITED', 'Too many requests');
        r = (
          await db.query(
            "INSERT INTO admin_recoveries(user_id,version,state,expires_at,demo) VALUES($1,$2,'email',now()+interval '30 minutes',$3) RETURNING *",
            [u.id, p.version, simulation],
          )
        ).rows[0];
      }
      const challenge = hash(r, code);
      await db.query(
        'UPDATE admin_recoveries SET sent_at=now(),attempts=0,sends=sends+1,challenge=$2 WHERE id=$1',
        [r.id, challenge],
      );
      await audit(db, u, 'recovery.mail', 'recovery', r.id, { stage: r.state });
      return { id: r.id, email: u.email, approved: r.state === 'approved', challenge };
    });
    try {
      await mail(ticket.email, code, ticket.approved);
    } catch {
      await pool.query('UPDATE admin_recoveries SET challenge=NULL WHERE id=$1 AND challenge=$2', [
        ticket.id,
        ticket.challenge,
      ]);
      fail(503, 'MAIL_UNAVAILABLE', 'Delivery failed');
    }
    success(res, { demoCode: simulation ? code : undefined, expiresIn: 300 });
  });
  api.post('/auth/admin-recovery/confirm', limit(40), async (req, res) => {
    const p = pending(req);
    const code = parse(z.string().regex(/^\d{8}$/), req.body?.code);
    const result = await transaction(pool, async (db) => {
      const u = await owner(db, p);
      const r = (
        await db.query(
          `SELECT * FROM admin_recoveries WHERE user_id=$1 AND version=$2 AND ${current}
    AND demo=$3 AND challenge IS NOT NULL AND sent_at>now()-interval '5 minutes' AND attempts<5 FOR UPDATE`,
          [u.id, p.version, simulation],
        )
      ).rows[0];
      if (!r) return null;
      if (!timingSafeEqual(Buffer.from(r.challenge), Buffer.from(hash(r, code)))) {
        await db.query('UPDATE admin_recoveries SET attempts=attempts+1 WHERE id=$1', [r.id]);
        return null;
      }
      if (r.state === 'email') {
        await db.query(
          "UPDATE admin_recoveries SET state='pending',expires_at=now()+interval '24 hours',challenge=NULL WHERE id=$1",
          [r.id],
        );
        await db.query(
          `INSERT INTO notifications(user_id,kind,ref) SELECT user_id,'recovery_request',$1 FROM admin_assignments WHERE level='root' AND user_id<>$2`,
          [r.id, u.id],
        );
        await audit(db, u, 'recovery.request', 'recovery', r.id, {});
        return { pending: true };
      }
      if (r.state !== 'approved') invalid();
      await db.query('UPDATE admin_recoveries SET challenge=NULL WHERE id=$1', [r.id]);
      await audit(db, u, 'recovery.proof', 'recovery', r.id, {});
      return { ticket: r.id };
    });
    if (!result) fail(422, 'INVALID_CODE', 'Wrong or expired code');
    if (result.pending) return success(res, result);
    p.setup = newSecret(p.id);
    p.recover = true;
    p.ticket = result.ticket;
    await save(req);
    success(res, { setupRequired: true });
  });
}
export function recoveryReviewRoutes(api, { pool, execute, success, audit, verifyReviewer }) {
  api.get('/admin/recoveries', async (req, res) => {
    const rows = (
      await pool.query(
        `SELECT r.id,r.user_id,u.name,u.email,a.level,a.duty,r.created_at,r.expires_at
    FROM admin_recoveries r JOIN users u ON u.id=r.user_id JOIN admin_assignments a ON a.user_id=u.id
    WHERE r.state='pending' AND r.version=u.auth_version AND u.status='active' AND r.expires_at>now() AND r.demo=$1
    ORDER BY r.created_at`,
        [simulation],
      )
    ).rows;
    success(res, rows);
  });
  api.patch('/admin/recoveries/:id', limiter(20, 600000), async (req, res) => {
    const b = parse(
      z
        .object({
          decision: z.enum(['approve', 'reject']),
          method: z.enum(['in_person', 'known_channel', 'unconfirmed']),
          code: z.string().regex(/^\d{6}$/),
        })
        .strict(),
      req.body,
    );
    if (b.decision === 'approve' && b.method === 'unconfirmed')
      fail(422, 'VALIDATION_ERROR', 'Independent verification required');
    const result = await execute(req, async (db, a) => {
      if (a.level !== 'root') fail(403, 'FORBIDDEN', 'Root only');
      const id = validId(req.params.id);
      const t = (
        await db.query(
          `SELECT r.*,u.auth_version,u.email FROM admin_recoveries r JOIN users u ON r.user_id=u.id JOIN admin_assignments a ON a.user_id=u.id
    WHERE r.id=$1 AND r.version=u.auth_version AND r.state='pending' AND u.status='active' AND r.expires_at>now() AND r.demo=$2 FOR UPDATE OF r,u`,
          [id, simulation],
        )
      ).rows[0];
      if (!t) invalid();
      if (t.user_id === req.user.id) fail(403, 'SELF_APPROVAL', 'Another reviewer is required');
      if (!(await verifyReviewer(db, req.user, b.code))) {
        await audit(db, req.user, 'admin.mfa_failed', 'recovery', id, {});
        return null;
      }
      let version = t.version;
      if (b.decision === 'approve') {
        version = (
          await db.query(
            'UPDATE users SET auth_version=auth_version+1 WHERE id=$1 RETURNING auth_version',
            [t.user_id],
          )
        ).rows[0].auth_version;
        await db.query("UPDATE admin_mfa SET suspended=true,recovery='{}' WHERE user_id=$1", [
          t.user_id,
        ]);
        await db.query(
          `WITH freed AS (UPDATE moderation_cases SET assigned_to=NULL WHERE assigned_to=$1 AND decision IS NULL RETURNING id)
      INSERT INTO moderation_events(case_id,actor_id,action) SELECT id,$2,'handover' FROM freed`,
          [t.user_id, req.user.id],
        );
      }
      await db.query(
        `UPDATE admin_recoveries SET state=$2,version=$3,reviewer=$4,method=$5,reviewed_at=now(),sent_at=NULL,sends=0,expires_at=now()+interval '30 minutes' WHERE id=$1`,
        [id, b.decision === 'approve' ? 'approved' : 'rejected', version, req.user.id, b.method],
      );
      await audit(db, req.user, 'recovery.' + b.decision, 'recovery', id, {
        method: b.method,
        user: t.user_id,
      });
      return { decision: b.decision, email: t.email };
    });
    if (!result) fail(422, 'MFA_INVALID', 'Enter a new authenticator code');
    const notice =
      result.decision === 'approve'
        ? 'Yêu cầu khôi phục đã được duyệt. Thiết bị cũ đã bị ngắt. Trong vòng 30 phút, hãy tự mở JobRadius, đăng nhập và liên kết thiết bị mới.'
        : 'Yêu cầu khôi phục đã bị từ chối. Liên hệ quản trị viên tối cao qua kênh nội bộ để kiểm tra.';
    let deliveryFailed = false;
    try {
      await mail(
        result.email,
        null,
        false,
        notice +
          ' Nếu bạn không gửi yêu cầu, hãy liên hệ ngay với người phụ trách. Không chia sẻ mã xác thực.',
      );
    } catch {
      deliveryFailed = true;
      await audit(pool, req.user, 'recovery.notice_failed', 'recovery', req.params.id, {});
    }
    success(res, { decision: result.decision, deliveryFailed });
  });
}
