import { TOTP } from 'otpauth';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { captchaText } from '../../server/src/captcha.js';
import { expect } from '@playwright/test';
export const password = 'DemoPassword123!';
export function field(scope, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // Label text includes the visual required star even though its span is aria-hidden.
  return scope.getByLabel(new RegExp(`^${escaped}\\s*\\*?$`));
}
export async function mutate(request, method, path, data) {
  const csrfResponse = await request.get('/api/v1/auth/csrf');
  expect(csrfResponse.ok()).toBeTruthy();
  const {
    data: { token },
  } = await csrfResponse.json();
  const extra = {};
  if (path === '/auth/register' || path === '/auth/login') {
    const url =
      path === '/auth/login' ? '/api/v1/auth/challenge?action=login' : '/api/v1/auth/challenge';
    const { id } = (await (await request.get(url)).json()).data;
    extra['X-Challenge'] = captchaText(id);
  }
  const response = await request.fetch(`/api/v1${path}`, {
    method,
    data,
    headers: { 'X-CSRF-Token': token, ...extra },
  });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBeTruthy();
  return (await response.json()).data;
}
export async function verifyMobile(request, phone) {
  const { demoCode } = await mutate(request, 'POST', '/me/phone/request', { phone });
  await mutate(request, 'POST', '/me/phone/verify', { phone, code: demoCode });
}
export function randomMobile() {
  return '09' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
}
export async function verifyMobileUI(dialog) {
  await expect(dialog.getByRole('button', { name: 'Xem lại', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Gửi mã OTP' }).click();
  const code = dialog.locator('.apply-otp output');
  await expect(code).toHaveText(/^\d{6}$/);
  await dialog.getByLabel('Mã OTP', { exact: true }).fill(await code.innerText());
  await dialog.getByRole('button', { name: 'Xác minh mã' }).click();
  await expect(dialog.locator('.otp-ok')).toBeVisible();
}
export async function account(browser, role, prefix, options = {}) {
  const context = await browser.newContext({ ...options, baseURL: 'http://localhost:3000' });
  await context.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  const email = `${prefix}-${role}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@e2e.local`;
  const user = await mutate(context.request, 'POST', '/auth/register', {
    name: `E2E ${role}`,
    email,
    password,
    role,
  });
  const code = (await (await context.request.get('/api/v1/me/verification')).json()).data;
  await mutate(context.request, 'POST', '/auth/verify-email', { code: code.demoCode });
  return { context, page: await context.newPage(), user, email };
}
// Give each test login its own authenticator without touching enrolled accounts.
async function adminFixture(email) {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString || !new URL(connectionString).pathname.endsWith('_test'))
    throw Error('Test database required');
  const db = new pg.Client({ connectionString });
  await db.connect();
  const target = randomUUID() + '@e2e.local';
  try {
    const result = await db.query(
      `WITH new_user AS (
   INSERT INTO users(email,name,password_hash,verified_at,role)
   SELECT $2,name,password_hash,now(),role FROM users WHERE email=$1 AND role='admin' RETURNING id)
   INSERT INTO admin_assignments(user_id,level,duty,city_id,region)
   SELECT n.id,a.level,a.duty,a.city_id,a.region FROM new_user n, admin_assignments a JOIN users u ON u.id=a.user_id WHERE u.email=$1`,
      [email, target],
    );
    expect(result.rowCount).toBe(1);
    return target;
  } finally {
    await db.end();
  }
}
export async function verifyCompany(browser, request) {
  const cityId = (await (await request.get('/api/v1/catalogs')).json()).data.cities.find(
    (c) => c.code === 'DN',
  ).id;
  const ticket = await mutate(request, 'POST', '/employer/verification', {
    cityId,
    registration: 'DEMO-12345',
  });
  const admin = await browser.newContext({ baseURL: 'http://localhost:3000' });
  try {
    await mutate(admin.request, 'POST', '/auth/login', {
      email: await adminFixture('admin@demo.local'),
      password,
    });
    const { secret } = (await (await admin.request.get('/api/v1/auth/admin-mfa')).json()).data;
    await mutate(admin.request, 'POST', '/auth/admin-mfa', {
      code: new TOTP({ secret }).generate(),
    });
    await mutate(admin.request, 'PATCH', '/admin/moderation-cases/' + ticket.id, {
      action: 'approve',
      note: 'Test',
    });
  } finally {
    await admin.close();
  }
}
export async function openLogin(page, url = '/login') {
  const challenge = page.waitForResponse(
    (r) => r.url().endsWith('/auth/challenge?action=login') && r.ok(),
  );
  await page.goto(url);
  await page
    .locator('input[name=challenge]:visible')
    .fill(captchaText((await (await challenge).json()).data.id));
}
export async function loginUI(page, email) {
  const staff = ['admin', 'founder', 'danang', 'central', 'north', 'south', 'hanoi', 'hcm'].some(
    (v) => email === v + '@demo.local',
  );
  if (staff) email = await adminFixture(email);
  await openLogin(page);
  await field(page, 'Email').fill(email);
  await field(page, 'Mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
  if (staff) {
    await expect(page).toHaveURL(/admin\/verify/);
    const secret = await page.locator('.admin-security details code').textContent();
    await page.locator('.admin-security [name=code]').fill(new TOTP({ secret }).generate());
    await page.getByRole('button', { name: 'Xác thực', exact: true }).click();
    await expect(page.locator('.recovery-list code')).toHaveCount(8);
    await page.locator('.admin-security .button.primary').click();
    await expect(page).toHaveURL(/\/admin$/);
    return {email,secret};
  }
}
export async function language(page, value) {
  // The actual shell uses a select with translated accessible label.
  await page.getByRole('combobox', { name: /^(Ngôn ngữ|Language)$/ }).selectOption(value);
  await expect(page.locator('html')).toHaveAttribute('lang', value);
}
export async function visibleFilters(page, testInfo) {
  if (testInfo.project.name.startsWith('mobile')) {
    await page.getByRole('button', { name: /^Bộ lọc(?: \(\d+\))?$/ }).click();
    return page.getByRole('dialog');
  }
  return page.locator('aside.filter-rail');
}
