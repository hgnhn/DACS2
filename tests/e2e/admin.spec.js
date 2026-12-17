import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { TOTP } from 'otpauth';
import { loginUI, openLogin, field, password } from './helpers.js';

test('admin invitation, MFA, finance isolation and permission change', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(100000);
  const email = randomUUID() + '@admin.test';
  await loginUI(page, 'admin@demo.local');
  await page.goto('/admin/operations');
  const team = page.locator('.admin-team');
  await team.locator('> summary').click();
  await team.getByText('Mời quản trị viên', { exact: true }).click();
  const form = team.locator('form').filter({ has: team.page().locator('[name=level]') });
  await form.locator('[name=name]').fill('Minh An');
  await form.locator('[name=email]').fill(email);
  await form.locator('[name=level]').selectOption('national');
  await form.locator('[name=duty]').selectOption('finance');
  await form.getByRole('button', { name: 'Tạo lời mời' }).click();
  const link = team.locator('a[href*="activate#"]');
  await expect(link).toBeVisible();
  const ctx = await browser.newContext({
    baseURL: 'http://localhost:3000',
    viewport: info.project.use.viewport,
  });
  try {
    const p = await ctx.newPage();
    await p.goto(await link.getAttribute('href'));
    await p.locator('[name=password]').fill(password);
    await p.locator('[name=repeat]').fill(password);
    await p.getByRole('button', { name: 'Đặt mật khẩu', exact: true }).click();
    await expect(p.getByText(/Đã đặt mật khẩu/)).toBeVisible();
    await openLogin(p);
    await field(p, 'Email').fill(email);
    await field(p, 'Mật khẩu').fill(password);
    await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(p).toHaveURL(/admin\/verify/);
    await expect(p.locator('.admin-security img')).toBeVisible();
    const secret = await p.locator('.admin-security details code').textContent();
    expect((await ctx.request.get('/api/v1/admin/revenue')).status()).toBe(401);
    await p.locator('input[name=code]').fill(new TOTP({ secret }).generate());
    await p.getByRole('button', { name: 'Xác thực', exact: true }).click();
    await expect(p.locator('.recovery-list code')).toHaveCount(8);
    await p.locator('.admin-security .button.primary').click();
    await expect(p.locator('.admin-finance')).toBeVisible();
    await expect(p.getByText('Phí đăng tuyển', { exact: true })).toBeVisible();
    await expect(p.getByRole('heading', { name: /Hàng chờ/ })).toHaveCount(0);
    expect((await ctx.request.get('/api/v1/admin/users')).status()).toBe(403);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    const row = team.locator('.market-row').filter({ hasText: email });
    await row.getByText('Quản lý quyền', { exact: true }).click();
    await row.locator('[name=duty]').selectOption('verification');
    await row.getByRole('button', { name: 'Lưu phân quyền' }).click();
    await expect(
      row.getByText('Xác minh doanh nghiệp và chứng chỉ', { exact: true }).first(),
    ).toBeVisible();
    expect((await ctx.request.get('/api/v1/admin/revenue')).status()).toBe(401);
  } finally {
    await ctx.close();
  }
});
