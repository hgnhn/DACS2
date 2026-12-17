import { createCipheriv, createDecipheriv, createHmac, randomBytes, hkdfSync } from 'node:crypto';
import { recoveryRoutes, recoveryState } from './recovery.js';
import { Secret, TOTP } from 'otpauth';
import QRCode from 'qrcode';
import argon2 from 'argon2';
import { z } from 'zod';
import { rateLimit } from 'express-rate-limit';
import { createTransport } from 'nodemailer';
import { config } from './config.js';
import { transaction } from './db.js';
import { fail, parse, password } from './domain.js';
import { demo, checkMailConfig } from './identity.js';

const key = hkdfSync(
  'sha256',
  process.env.ADMIN_MFA_KEY || config.sessionSecret,
  'JobRadius',
  'admin-totp-v1',
  32,
);
const digest = (purpose, s) =>
  createHmac('sha256', config.sessionSecret)
    .update(purpose + ':' + s)
    .digest('hex');
const expired = () => fail(401, 'MFA_EXPIRED', 'Sign in again');
function seal(user, secret) {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(user));
  return Buffer.concat([
    iv,
    cipher.update(secret, 'utf8'),
    cipher.final(),
    cipher.getAuthTag(),
  ]).toString('base64');
}
function open(user, value) {
  const b = Buffer.from(value, 'base64'),
    cipher = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  cipher.setAAD(Buffer.from(user));
  cipher.setAuthTag(b.subarray(-16));
  return Buffer.concat([cipher.update(b.subarray(12, -16)), cipher.final()]).toString('utf8');
}
const newSecret = (id) => seal(id, new Secret({ size: 20 }).base32);
function authenticator(p, secret) {
  return new TOTP({
    issuer: 'JobRadius',
    label: p.email,
    secret: open(p.id, secret),
    digits: 6,
    period: 30,
    algorithm: 'SHA1',
  });
}
export async function verifyReviewer(db, user, code) {
  const recent = await db.query(
    "SELECT 1 FROM audit_logs WHERE actor_id=$1 AND action='admin.mfa_failed' AND created_at>now()-interval '10 minutes' LIMIT 5",
    [user.id],
  );
  if (recent.rowCount >= 5) fail(429, 'RATE_LIMITED', 'Too many attempts');
  const f = (
    await db.query('SELECT * FROM admin_mfa WHERE user_id=$1 AND NOT suspended FOR UPDATE', [
      user.id,
    ])
  ).rows[0];
  if (!f) return false;
  const time = Date.now();
  const delta = authenticator(user, f.secret).validate({ token: code, timestamp: time, window: 1 });
  const step = Math.floor(time / 30000) + delta;
  if (delta === null || step <= Number(f.last_step)) return false;
  await db.query('UPDATE admin_mfa SET last_step=$2 WHERE user_id=$1', [user.id, step]);
  return true;
}
export async function startAdminLogin(pool, req, user, { regenerate, save, token }) {
  const record = (
    await pool.query(
      'SELECT EXISTS(SELECT FROM admin_mfa WHERE user_id=$1) AS enrolled FROM admin_assignments WHERE user_id=$1',
      [user.id],
    )
  ).rows[0];
  if (!record || !user.verified_at) fail(403, 'FORBIDDEN', 'Inactive assignment');
  await regenerate(req);
  req.session.csrf = token();
  req.session.adminLogin = {
    id: user.id,
    email: user.email,
    version: user.auth_version,
    until: Date.now() + 300000,
    setup: record.enrolled ? null : newSecret(user.id),
  };
  await save(req);
  return { mfaRequired: true };
}
function pending(req) {
  const p = req.session.adminLogin;
  if (!p || p.until <= Date.now() || req.user) expired();
  return p;
}
export async function createInvite(db, user) {
  checkMailConfig();
  const value = randomBytes(32).toString('hex');
  await db.query(
    `INSERT INTO admin_invites(user_id,digest,expires_at) VALUES($1,$2,now()+interval '24 hours')
 ON CONFLICT(user_id) DO UPDATE SET digest=excluded.digest,expires_at=excluded.expires_at`,
    [user.id, digest('activate', value)],
  );
  return {
    id: user.id,
    email: user.email,
    link: new URL('/admin/activate#' + value, config.origin).href,
  };
}
export async function sendInvite({ id, email, link }) {
  if (demo && !process.env.SMTP_URL && !process.env.MAIL_FROM) return { id, demoLink: link };
  try {
    await createTransport({
      url: process.env.SMTP_URL,
      requireTLS: true,
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 15000,
    }).sendMail({
      from: process.env.MAIL_FROM,
      to: email,
      subject: 'Kích hoạt tài khoản quản trị JobRadius',
      text:
        'Bạn được mời tham gia quản trị JobRadius. Hãy tự đặt mật khẩu và liên kết ứng dụng xác thực. Liên kết dùng một lần trong 24 giờ. Không chia sẻ liên kết này.\n\n' +
        link,
    });
    return { id };
  } catch {
    return { id, deliveryFailed: true };
  }
}
export function adminAuthRoutes(api, { pool, success, audit, authenticate, sessionUser, save }) {
  const limit = (n) =>
    rateLimit({
      limit: n,
      windowMs: 900000,
      legacyHeaders: false,
      standardHeaders: 'draft-8',
      message: { error: { code: 'RATE_LIMITED', message: 'Try again later' } },
    });
  recoveryRoutes(api, { pool, pending, success, limit, save, audit, newSecret });
  api.post('/auth/admin-activate', limit(20), async (req, res) => {
    const b = parse(
      z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), password }).strict(),
      req.body,
    );
    await transaction(pool, async (db) => {
      const u = (
        await db.query(
          `SELECT u.id FROM users u JOIN admin_invites i ON i.user_id=u.id JOIN admin_assignments a ON a.user_id=u.id
      WHERE i.digest=$1 AND i.expires_at>now() AND u.status='active' AND u.role='admin' AND u.verified_at IS NULL FOR UPDATE OF u,i`,
          [digest('activate', b.token)],
        )
      ).rows[0];
      if (!u) fail(422, 'INVITE_INVALID', 'Invalid or expired invitation');
      await db.query(
        'UPDATE users SET verified_at=now(),password_hash=$2,auth_version=auth_version+1 WHERE id=$1',
        [u.id, await argon2.hash(b.password)],
      );
      await db.query('DELETE FROM admin_invites WHERE user_id=$1', [u.id]);
      await audit(db, u, 'admin.activate', 'user', u.id, {});
    });
    success(res, { activated: true });
  });
  api.get('/auth/admin-mfa', limit(60), async (req, res) => {
    const p = pending(req);
    const user = (
      await pool.query(
        "SELECT f.suspended FROM users u LEFT JOIN admin_mfa f ON f.user_id=u.id WHERE u.id=$1 AND u.status='active' AND u.auth_version=$2",
        [p.id, p.version],
      )
    ).rows[0];
    if (!user) expired();
    if (!p.setup)
      return success(res, {
        setup: false,
        suspended: !!user.suspended,
        recovery: await recoveryState(pool, p),
      });
    const otp = authenticator(p, p.setup);
    success(res, {
      setup: true,
      secret: otp.secret.base32,
      qr: await QRCode.toDataURL(otp.toString(), { width: 240, margin: 4 }),
    });
  });
  api.post('/auth/admin-mfa', limit(40), async (req, res) => {
    const p = pending(req);
    const code = parse(
      z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^(?:\d{6}|[0-9a-f]{16})$/),
      req.body?.code,
    );
    const result = await transaction(pool, async (db) => {
      const u = (
        await db.query(
          `SELECT u.* FROM users u JOIN admin_assignments a ON a.user_id=u.id
       WHERE u.id=$1 AND u.role='admin' AND u.verified_at IS NOT NULL AND u.status='active' AND u.auth_version=$2 FOR NO KEY UPDATE OF u`,
          [p.id, p.version],
        )
      ).rows[0];
      if (!u || p.until <= Date.now()) expired();
      const errors = await db.query(
        `SELECT 1 FROM audit_logs WHERE actor_id=$1 AND action='admin.mfa_failed' AND created_at>now()-interval '10 minutes' LIMIT 5`,
        [u.id],
      );
      if (errors.rowCount >= 5) fail(429, 'RATE_LIMITED', 'Too many attempts');
      const current = (
        await db.query('SELECT * FROM admin_mfa WHERE user_id=$1 FOR UPDATE', [u.id])
      ).rows[0];
      if ((!current && !p.setup) || (current && p.setup && !p.recover)) expired();
      if (current?.suspended && !p.ticket) fail(403, 'MFA_SUSPENDED', 'Complete recovery');
      if (p.ticket) {
        const ticket = await db.query(
          "SELECT 1 FROM admin_recoveries WHERE id=$1 AND user_id=$2 AND version=$3 AND state='approved' AND expires_at>now() FOR UPDATE",
          [p.ticket, u.id, p.version],
        );
        if (!ticket.rowCount) expired();
      }
      if (!p.setup && code.length === 16) {
        const hash = digest('recovery:' + u.id, code);
        if (current.recovery.includes(hash)) {
          await db.query(
            'UPDATE admin_mfa SET recovery=array_remove(recovery,$2) WHERE user_id=$1',
            [u.id, hash],
          );
          await audit(db, u, 'admin.recover', 'user', u.id, {});
          return { recover: true };
        }
      } else if (code.length === 6) {
        const time = Date.now();
        const delta = authenticator(p, p.setup || current.secret).validate({
          token: code,
          timestamp: time,
          window: 1,
        });
        const step = Math.floor(time / 30000) + delta;
        if (delta !== null && (p.setup || step > Number(current.last_step))) {
          let recoveryCodes;
          if (p.setup) {
            recoveryCodes = Array.from({ length: 8 }, () => randomBytes(8).toString('hex'));
            await db.query(
              `INSERT INTO admin_mfa(user_id,secret,last_step,recovery) VALUES($1,$2,$3,$4)
          ON CONFLICT(user_id) DO UPDATE SET secret=excluded.secret,last_step=excluded.last_step,recovery=excluded.recovery,enrolled_at=now(),suspended=false`,
              [u.id, p.setup, step, recoveryCodes.map((c) => digest('recovery:' + u.id, c))],
            );
            await db.query(
              `UPDATE admin_recoveries SET state=CASE WHEN id=$2 THEN 'used' ELSE 'cancelled' END,challenge=NULL WHERE user_id=$1 AND state IN ('email','pending','approved')`,
              [u.id, p.ticket || null],
            );
            u.auth_version = (
              await db.query(
                'UPDATE users SET auth_version=auth_version+1 WHERE id=$1 RETURNING auth_version',
                [u.id],
              )
            ).rows[0].auth_version;
          } else await db.query('UPDATE admin_mfa SET last_step=$2 WHERE user_id=$1', [u.id, step]);
          await audit(db, u, p.setup ? 'admin.mfa_enrolled' : 'admin.login', 'user', u.id, {});
          return { user: u, recoveryCodes };
        }
      }
      await audit(db, u, 'admin.mfa_failed', 'user', u.id, {});
      return null;
    });
    if (!result) fail(422, 'MFA_INVALID', 'Invalid or reused code');
    if (result.recover) {
      p.recover = true;
      p.setup = newSecret(p.id);
      await save(req);
      return success(res, { setupRequired: true });
    }
    await authenticate(req, result.user, true);
    success(res, { user: sessionUser(result.user), recoveryCodes: result.recoveryCodes });
  });
}
