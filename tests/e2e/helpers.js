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
  const response = await request.fetch(`/api/v1${path}`, {
    method,
    data,
    headers: { 'X-CSRF-Token': token },
  });
  expect(response.ok(), `${method} ${path}: ${await response.text()}`).toBeTruthy();
  return (await response.json()).data;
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
  return { context, page: await context.newPage(), user, email };
}
export async function loginUI(page, email) {
  await page.goto('/login');
  await field(page, 'Email').fill(email);
  await field(page, 'Mật khẩu').fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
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
