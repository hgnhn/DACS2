import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { config } from './config.js';
import { transaction } from './db.js';
import { fail, parse } from './domain.js';
import { limiter, demo } from './identity.js';
import { normalizedPhone, validMobile } from '../../shared/resume.js';

const phoneField = z.string().max(40).refine(validMobile).transform(normalizedPhone);
const sign = (...values) =>
  createHmac('sha256', config.sessionSecret)
    .update(JSON.stringify(['sms', ...values]))
    .digest('hex');
const unavailable = () => fail(503, 'SMS_UNAVAILABLE', 'SMS delivery unavailable');
export function smsMode() {
  const { SMS_GATEWAY_URL: url, SMS_GATEWAY_TOKEN: token } = process.env;
  if (demo && !url && !token) return 'demo';
  if (!token || !url || !URL.canParse(url) || new URL(url).protocol !== 'https:') return 'off';
  return 'live';
}

async function deliver(id, phone, code) {
  const reply = await fetch(process.env.SMS_GATEWAY_URL, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: 'Bearer ' + process.env.SMS_GATEWAY_TOKEN,
      'Content-Type': 'application/json',
      'Idempotency-Key': id,
    },
    body: JSON.stringify({
      to: '+84' + phone.slice(1),
      message: `Ma OTP JobRadius cua ban la ${code}. Hieu luc 5 phut. Khong chia se ma nay.`,
    }),
  });
  await reply.body?.cancel();
  if (!reply.ok) throw new Error('SMS rejected');
}

export async function verifiedPhone(db, userId) {
  return (
    (
      await db.query('SELECT phone FROM verified_phones WHERE user_id=$1 AND demo=$2', [
        userId,
        smsMode() === 'demo',
      ])
    ).rows[0]?.phone || ''
  );
}

export function phoneRoutes(api, { pool, mustRole, lockActor, success }) {
  const candidate = mustRole('candidate');
  const ipLimit = rateLimit({
    limit: 30,
    windowMs: 900000,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Try again later' } },
  });
  api.post('/me/phone/request', candidate, ipLimit, limiter(8, 900000), async (req, res) => {
    const { phone } = parse(z.object({ phone: phoneField }).strict(), req.body);
    const mode = smsMode();
    if (mode === 'off') unavailable();
    const target = sign('target', phone);
    const id = randomUUID(),
      code = String(randomInt(100000, 1000000));
    await transaction(pool, async (db) => {
      const { id: user } = await lockActor(db, req.user);
      if ((await verifiedPhone(db, user)) === phone)
        fail(409, 'ALREADY_VERIFIED', 'Phone already verified');
      // Serialize requests to the same destination across accounts and API instances.
      await db.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1525))', [target]);
      const limits = (
        await db.query(
          `SELECT count(*) FILTER (WHERE user_id=$1) AS per_user,
       count(*) FILTER (WHERE target=$2) AS per_phone,
       bool_or(user_id=$1 AND created_at>now()-interval '60 seconds') AS cooling
       FROM phone_challenges WHERE (user_id=$1 OR target=$2) AND created_at>now()-interval '15 minutes'`,
          [user, target],
        )
      ).rows[0];
      if (limits.cooling || limits.per_user >= 3 || limits.per_phone >= 5)
        fail(429, 'RATE_LIMITED', 'Too many SMS requests');
      await db.query('UPDATE phone_challenges SET used=true WHERE user_id=$1 AND NOT used', [user]);
      await db.query('INSERT INTO phone_challenges(id,user_id,target,digest) VALUES($1,$2,$3,$4)', [
        id,
        user,
        target,
        sign(mode, user, id, phone, code),
      ]);
    });
    if (mode === 'live') {
      try {
        await deliver(id, phone, code);
      } catch {
        await pool.query('UPDATE phone_challenges SET used=true WHERE id=$1', [id]);
        unavailable();
      }
    }
    res.set('Cache-Control', 'no-store');
    success(res, { expiresIn: 300, retryIn: 60, demoCode: mode === 'demo' ? code : undefined });
  });
  api.post('/me/phone/verify', candidate, limiter(20, 900000), async (req, res) => {
    const { phone, code } = parse(
      z.object({ phone: phoneField, code: z.string().regex(/^\d{6}$/) }).strict(),
      req.body,
    );
    const ok = await transaction(pool, async (db) => {
      const { id: user } = await lockActor(db, req.user);
      const row = (
        await db.query(
          `SELECT id,digest FROM phone_challenges WHERE user_id=$1 AND NOT used AND attempts<5 AND created_at>now()-interval '5 minutes' FOR UPDATE`,
          [user],
        )
      ).rows[0];
      if (!row) return false;
      const matches = timingSafeEqual(
        Buffer.from(row.digest),
        Buffer.from(sign(smsMode(), user, row.id, phone, code)),
      );
      await db.query(
        'UPDATE phone_challenges SET attempts=attempts+1,used=($2 OR attempts>=4) WHERE id=$1',
        [row.id, matches],
      );
      if (matches)
        await db.query(
          `INSERT INTO verified_phones(user_id,phone,demo) VALUES($1,$2,$3)
       ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone, demo=excluded.demo, verified_at=now()`,
          [user, phone, smsMode() === 'demo'],
        );
      return matches;
    });
    if (!ok) fail(422, 'INVALID_CODE', 'Invalid or expired OTP');
    success(res, { verifiedPhone: phone });
  });
}
