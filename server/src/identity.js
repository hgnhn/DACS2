import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { createTransport } from 'nodemailer';
import { transaction } from './db.js';
import { config } from './config.js';
import { fail } from './domain.js';
import { rateLimit } from 'express-rate-limit';

import { localDemo as demo, challenge } from './captcha.js';
export { demo };
const demoMail = demo && !process.env.SMTP_URL && !process.env.MAIL_FROM;
const digest = (id, code) =>
  createHmac('sha256', config.sessionSecret)
    .update(id + ':' + code)
    .digest('hex');
export function verified(req, res, next) {
  if (!req.user?.verified_at) fail(403, 'EMAIL_UNVERIFIED', 'Verify your email first');
  next();
}
export async function company(db, id) {
  const row = (await db.query('SELECT * FROM companies WHERE owner_id=$1', [id])).rows[0];
  if (row?.verification !== 'verified')
    fail(403, 'COMPANY_UNVERIFIED', 'Verify your company first');
  return row;
}
export function limiter(limit, windowMs = 86400000) {
  return rateLimit({
    limit,
    windowMs,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => req.user.id,
    message: { error: { code: 'RATE_LIMITED', message: 'Try again later' } },
  });
}
function previewCode(id) {
  return String(100000 + (parseInt(digest('preview-mail', id).slice(0, 10), 16) % 900000));
}
export function checkMailConfig() {
  if (!demoMail && (!process.env.SMTP_URL || !process.env.MAIL_FROM))
    fail(503, 'MAIL_UNAVAILABLE', 'Email service not configured');
}
export async function sendVerification(pool, lockActor, user) {
  checkMailConfig();
  const id = randomUUID();
  const code = demoMail ? previewCode(id) : String(randomInt(100000, 1000000));
  await transaction(pool, async (db) => {
    const u = await lockActor(db, user);
    if (u.verified_at) fail(409, 'ALREADY_VERIFIED', 'Already verified');
    const recent = await db.query(
      "SELECT created_at>now()-interval '60 seconds' AS cooling FROM verification_requests WHERE user_id=$1 AND created_at>now()-interval '15 minutes' ORDER BY created_at DESC LIMIT 3",
      [u.id],
    );
    if (recent.rowCount >= 3 || recent.rows[0]?.cooling)
      fail(429, 'RATE_LIMITED', 'Wait before requesting another code');
    await db.query('UPDATE verification_requests SET used=true WHERE user_id=$1 AND NOT used', [
      u.id,
    ]);
    await db.query('INSERT INTO verification_requests(id,user_id,digest) VALUES($1,$2,$3)', [
      id,
      u.id,
      digest(u.id, code),
    ]);
  });
  if (!demoMail) {
    try {
      const transport = createTransport({
        url: process.env.SMTP_URL,
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 15000,
        requireTLS: true,
      });
      await transport.sendMail({
        from: process.env.MAIL_FROM,
        to: user.email,
        subject: 'Xác minh email JobRadius · Verify your email',
        text: `Mã xác minh JobRadius của bạn là ${code}. Mã có hiệu lực trong 10 phút. Không chia sẻ mã này. Nếu bạn không đăng ký, hãy bỏ qua thư này.\n\nYour JobRadius verification code is ${code}. It expires in 10 minutes. If you did not sign up, ignore this message.`,
      });
    } catch {
      await pool.query('DELETE FROM verification_requests WHERE id=$1 AND NOT used', [id]);
      fail(503, 'MAIL_UNAVAILABLE', 'Email delivery failed');
    }
  }
}
export function identityRoutes(api, { pool, mustAuth, lockActor, success }) {
  api.get(
    '/auth/challenge',
    rateLimit({
      limit: 120,
      windowMs: 900000,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      message: { error: { code: 'RATE_LIMITED', message: 'Try again later' } },
    }),
    async (req, res) => success(res, await challenge(req)),
  );
  api.get('/me/verification', mustAuth, async (req, res) => {
    const assignment =
      req.user.role === 'admin'
        ? (await pool.query('SELECT * FROM admin_assignments WHERE user_id=$1', [req.user.id]))
            .rows[0]
        : undefined;
    const last =
      !req.user.verified_at &&
      (
        await pool.query(
          `SELECT id,digest,attempts,used,created_at,now() AS server_time,
           lead(created_at,2) OVER (ORDER BY created_at DESC) AS third
           FROM verification_requests WHERE user_id=$1 AND created_at>now()-interval '15 minutes'
           ORDER BY created_at DESC LIMIT 1`,
          [req.user.id],
        )
      ).rows[0];
    const elapsed = last ? Math.floor((last.server_time - last.created_at) / 1000) : 600;
    const active = last && !last.used && last.attempts < 5 && elapsed < 600;
    const preview = active && demoMail ? previewCode(last.id) : undefined;
    success(res, {
      verified: !!req.user.verified_at,
      demo,
      assignment,
      demoMail,
      expiresIn: active ? 600 - elapsed : 0,
      retryIn: Math.max(
        0,
        60 - elapsed,
        last?.third ? 900 - Math.floor((last.server_time - last.third) / 1000) : 0,
      ),
      demoCode: preview && digest(req.user.id, preview) === last.digest ? preview : undefined,
    });
  });
  api.post('/auth/resend-verification', mustAuth, limiter(6, 900000), async (req, res) => {
    await sendVerification(pool, lockActor, req.user);
    success(res, { sent: true });
  });
  api.post('/auth/verify-email', mustAuth, limiter(15, 900000), async (req, res) => {
    const ok = await transaction(pool, async (db) => {
      const u = await lockActor(db, req.user);
      const v = (
        await db.query(
          "SELECT * FROM verification_requests WHERE user_id=$1 AND NOT used AND attempts<5 AND created_at>now()-interval '10 minutes' FOR UPDATE",
          [u.id],
        )
      ).rows[0];
      if (!v) return false;
      const valid =
        typeof req.body?.code === 'string' &&
        /^\d{6}$/.test(req.body.code) &&
        timingSafeEqual(Buffer.from(v.digest), Buffer.from(digest(u.id, req.body.code)));
      await db.query('UPDATE verification_requests SET attempts=attempts+1,used=$2 WHERE id=$1', [
        v.id,
        valid,
      ]);
      if (valid) await db.query('UPDATE users SET verified_at=now() WHERE id=$1', [u.id]);
      return valid;
    });
    if (!ok) fail(422, 'INVALID_CODE', 'Code expired or incorrect');
    success(res, { verified: true });
  });
}
