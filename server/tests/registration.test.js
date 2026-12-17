import { afterEach, it, vi, expect } from 'vitest';
const sendMail = vi.hoisted(() => vi.fn());
vi.mock('nodemailer', () => ({ createTransport: () => ({ sendMail }) }));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
  vi.clearAllMocks();
});
it('image CAPTCHA is short lived and spent on the first attempt', async () => {
  const { challenge, captchaText, checkChallenge } = await import('../src/captcha.js');
  const req = { session: {}, get: () => answer },
    next = vi.fn();
  let answer = '000000';
  const first = await challenge(req);
  expect(Object.keys(first)).toEqual(['id', 'image']);
  await expect(checkChallenge('register')(req, {}, next)).rejects.toMatchObject({
    code: 'CHALLENGE_FAILED',
  });
  req.session.challenges.register = first.id;
  answer = captchaText(first.id);
  await expect(checkChallenge('register')(req, {}, next)).rejects.toMatchObject({
    code: 'CHALLENGE_FAILED',
  });
  const fresh = await challenge(req);
  answer = captchaText(fresh.id);
  vi.useFakeTimers();
  vi.advanceTimersByTime(301000);
  await expect(checkChallenge('register')(req, {}, next)).rejects.toMatchObject({
    code: 'CHALLENGE_FAILED',
  });
  expect(next).not.toHaveBeenCalled();
});
it('live configuration never falls back to a local image or a test inbox', async () => {
  vi.stubEnv('JOBRADIUS_MODE', 'live');
  const { challenge } = await import('../src/captcha.js');
  const { checkMailConfig } = await import('../src/identity.js');
  await expect(challenge({})).rejects.toMatchObject({ code: 'CAPTCHA_UNAVAILABLE' });
  expect(checkMailConfig).toThrow(/Email service/);
});
it('requires Turnstile success, configured hostname and registration action', async () => {
  vi.stubEnv('TURNSTILE_SITE_KEY', 'public-key').stubEnv('TURNSTILE_SECRET', 'private-key');
  const { challenge, checkChallenge } = await import('../src/captcha.js');
  const remote = vi.fn();
  vi.stubGlobal('fetch', remote);
  const req = { get: () => 'example-token' },
    next = vi.fn();
  expect(await challenge(req)).toEqual({ siteKey: 'public-key' });
  const expected = { hostname: 'localhost', success: true, action: 'register' };
  for (const patch of [{ success: false }, { action: 'login' }, { hostname: 'invalid.example' }]) {
    remote.mockResolvedValueOnce(Response.json({ ...expected, ...patch }));
    await expect(checkChallenge('register')(req, {}, next)).rejects.toMatchObject({
      code: 'CHALLENGE_FAILED',
    });
  }
  remote.mockRejectedValueOnce(new Error('offline'));
  await expect(checkChallenge('register')(req, {}, next)).rejects.toMatchObject({
    code: 'CAPTCHA_UNAVAILABLE',
  });
  remote.mockResolvedValueOnce(Response.json(expected));
  await checkChallenge('register')(req, {}, next);
  remote.mockResolvedValueOnce(Response.json(expected));
  await expect(checkChallenge('login')(req, {}, next)).rejects.toMatchObject({
    code: 'CHALLENGE_FAILED',
  });
  remote.mockResolvedValueOnce(Response.json({ ...expected, action: 'login' }));
  await checkChallenge('login')(req, {}, next);
  expect(next).toHaveBeenCalledTimes(2);
});
it('uses the SMTP transport and keeps the emailed code out of storage and responses', async () => {
  vi.stubEnv('SMTP_URL', 'smtps://mail.example.invalid').stubEnv(
    'MAIL_FROM',
    'no-reply@example.invalid',
  );
  const { sendVerification } = await import('../src/identity.js');
  const user = { id: 'abc', email: 'recipient@example.invalid' };
  const db = { query: vi.fn(async () => ({ rows: [], rowCount: 0 })), release: vi.fn() };
  const pool = { connect: async () => db, query: db.query };
  const issue = () => sendVerification(pool, async () => user, user);
  expect(await issue()).toBeUndefined();
  const message = sendMail.mock.calls[0][0];
  expect(message.to).toBe(user.email);
  const otp = message.text.match(/\b\d{6}\b/)[0];
  const insert = db.query.mock.calls.find(([sql]) => sql.startsWith('INSERT'));
  expect(insert[1][2]).toMatch(/^[a-f0-9]{64}$/);
  expect(insert[1]).not.toContain(otp);
  sendMail.mockRejectedValueOnce(new Error('SMTP offline'));
  await expect(issue()).rejects.toMatchObject({ code: 'MAIL_UNAVAILABLE' });
  expect(db.query.mock.lastCall[0]).toMatch(/^DELETE FROM verification_requests/);
});
