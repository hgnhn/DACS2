import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import sharp from 'sharp';
import { config } from './config.js';
import { fail } from './domain.js';

export const localDemo =
  process.env.JOBRADIUS_MODE !== 'live' &&
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(config.origin);
export const useTurnstile =
  !localDemo || Boolean(process.env.TURNSTILE_SITE_KEY || process.env.TURNSTILE_SECRET);
const alphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
// A fresh nonce identifies each image. Only the server can derive its six letters.
export function captchaText(id) {
  const bytes = createHmac('sha256', config.sessionSecret)
    .update('auth-image:' + id)
    .digest();
  return Array.from(bytes.subarray(0, 6), (byte) => alphabet[byte % alphabet.length]).join('');
}
export async function captchaImage(id) {
  const dots = Array.from(
    { length: 80 },
    () =>
      `<circle cx="${randomInt(220)}" cy="${randomInt(68)}" r="1.2" fill="#1d7071" opacity=".28"/>`,
  ).join('');
  const letters = [...captchaText(id)]
    .map((c, i) => {
      const x = 25 + i * 34,
        y = randomInt(42, 53);
      return `<text x="${x}" y="${y}" text-anchor="middle" transform="rotate(${randomInt(-18, 19)} ${x} ${y})" font-size="${randomInt(33, 40)}" font-weight="bold" font-family="DejaVu Sans,Arial,sans-serif" fill="${i % 2 ? '#15395b' : '#11675b'}">${c}</text>`;
    })
    .join('');
  const curves = Array.from(
    { length: 3 },
    () =>
      `<path d="M0 ${randomInt(68)} Q110 ${randomInt(-25, 94)} 220 ${randomInt(68)}" fill="none" stroke="#287f88" opacity=".45" stroke-width="1.6"/>`,
  ).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="136" viewBox="0 0 220 68"><rect width="220" height="68" fill="#e8f4f2"/>${dots}${letters}${curves}</svg>`;
  const png = await sharp(Buffer.from(svg)).png().toBuffer();
  return 'data:image/png;base64,' + png.toString('base64');
}
// Local previews use one process. Published instances exclusively use Turnstile.
const pending = new Map();
function configured() {
  if (!process.env.TURNSTILE_SITE_KEY || !process.env.TURNSTILE_SECRET)
    fail(503, 'CAPTCHA_UNAVAILABLE', 'Captcha unavailable');
}
export async function challenge(req) {
  const action = req.query?.action ?? 'register';
  if (action !== 'register' && action !== 'login')
    fail(422, 'VALIDATION_ERROR', 'Unknown CAPTCHA action');
  if (useTurnstile) {
    configured();
    return { siteKey: process.env.TURNSTILE_SITE_KEY };
  }
  const now = Date.now();
  for (const [id, expiry] of pending) if (expiry <= now) pending.delete(id);
  if (pending.size >= 3000) fail(429, 'RATE_LIMITED', 'Try again later');
  const challenges = (req.session.challenges ??= {});
  if (challenges[action]) pending.delete(challenges[action]);
  const id = randomUUID();
  challenges[action] = id;
  pending.set(id, now + 300000);
  return { id, image: await captchaImage(id) };
}
export function checkChallenge(action) {
  return async (req, res, next) => {
    const token = (req.get('x-challenge') || '').trim();
    if (!useTurnstile) {
      const id = req.session.challenges?.[action];
      const expiry = pending.get(id);
      pending.delete(id);
      if (id) delete req.session.challenges[action];
      if (
        expiry > Date.now() &&
        /^[a-z0-9]{6}$/i.test(token) &&
        timingSafeEqual(Buffer.from(token.toUpperCase()), Buffer.from(captchaText(id)))
      )
        return next();
    } else if (token && token.length <= 2048) {
      configured();
      let data;
      try {
        const result = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          body: new URLSearchParams({ secret: process.env.TURNSTILE_SECRET, response: token }),
          signal: AbortSignal.timeout(6000),
        });
        if (!result.ok) throw Error();
        data = await result.json();
      } catch {
        fail(503, 'CAPTCHA_UNAVAILABLE', 'Captcha service unavailable');
      }
      if (
        data?.success === true &&
        data.hostname === new URL(config.origin).hostname &&
        data.action === action
      )
        return next();
    }
    fail(422, 'CHALLENGE_FAILED', 'Invalid or expired CAPTCHA');
  };
}
