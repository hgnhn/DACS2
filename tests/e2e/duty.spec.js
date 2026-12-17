import { test, expect } from '@playwright/test';
import { TOTP } from 'otpauth';
import { loginUI, openLogin, field, password } from './helpers.js';

test('duty roster and supervised recovery without backup codes', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(110000);
  const reviewer = await loginUI(page, 'admin@demo.local');
  const owner = await browser.newContext({
    baseURL: 'http://localhost:3000',
    viewport: info.project.use.viewport,
  });
  try {
    const p = await owner.newPage();
    const account = await loginUI(p, 'danang@demo.local');
    await page.goto('/admin/operations');
    const roster = page.locator('details.duty').filter({ hasText: 'Lịch trực' });
    await roster.locator('>summary').click();
    await roster.locator('.new-shift summary').click();
    const select = roster.locator('[name=userId]');
    const option = select.locator('option').filter({ hasText: account.email });
    await select.selectOption(await option.getAttribute('value'));
    await roster.locator('[name=capacity]').fill('3');
    await roster.getByRole('button', { name: 'Lưu lịch trực' }).click();
    await expect(roster.getByText('0/3 vụ', { exact: false }).first()).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBeTruthy();
    await roster.screenshot({ path: '.local/duty-' + info.project.name + '.png' });
    await p.getByRole('button', { name: 'Thông báo', exact: true }).click();
    await p
      .getByRole('link', { name: /Lịch trực của bạn đã thay đổi/ })
      .first()
      .click();
    await expect(p).toHaveURL(/operations#shift-/);
    const shift = p.locator('details#shift ' + new URL(p.url()).hash);
    await expect(shift).toBeFocused();
    await expect(shift).toBeInViewport();
    await roster.getByRole('button', { name: 'Hủy ca', exact: true }).first().click();
    await roster.getByRole('button', { name: 'Xác nhận hủy ca' }).click();
    await expect(roster.getByRole('button', { name: 'Xác nhận hủy ca' })).toHaveCount(0);
    await owner.clearCookies();
    const signIn = async () => {
      await openLogin(p);
      await field(p, 'Email').fill(account.email);
      await field(p, 'Mật khẩu').fill(password);
      await p.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
      await expect(p).toHaveURL(/admin\/verify/);
    };
    async function confirmMail() {
      await p.getByRole('button', { name: 'Gửi mã qua email' }).click();
      const code = await p.locator('.lost-factor output').textContent();
      await p.locator('.lost-factor input[name=code]').fill(code);
      await p.locator('.lost-factor .button.primary').click();
    }
    await signIn();
    await p.getByRole('button', { name: /Mất cả thiết bị/ }).click();
    await confirmMail();
    await expect(p.getByText('Đang chờ xác minh độc lập')).toBeVisible();
    await page.getByRole('button', { name: 'Thông báo', exact: true }).click();
    await page
      .getByRole('link', { name: /Yêu cầu khôi phục 2FA chờ duyệt/ })
      .first()
      .click();
    const desk = page.locator('details#recovery');
    await expect(page).toHaveURL(/operations#recovery-/);
    const recovery = desk.locator(new URL(page.url()).hash);
    await expect(recovery).toBeFocused();
    await expect(recovery).toBeInViewport();
    const row = desk.locator('.market-row').filter({ hasText: account.email });
    await row.locator('[name=method]').selectOption('in_person');
    await row.locator('[name=decision]').selectOption('approve');
    await row
      .locator('[name=code]')
      .fill(new TOTP({ secret: reviewer.secret }).generate({ timestamp: Date.now() + 30000 }));
    await row.getByRole('button', { name: 'Xác nhận quyết định' }).click();
    await expect(row).toHaveCount(0);
    await signIn();
    await expect(p.getByText('Đã duyệt khôi phục')).toBeVisible();
    await confirmMail();
    const secret = await p.locator('.admin-security details code').textContent();
    expect(secret).not.toBe(account.secret);
    await p.locator('input[name=code]').fill(new TOTP({ secret }).generate());
    await p.getByRole('button', { name: 'Xác thực', exact: true }).click();
    await expect(p.locator('.recovery-list code')).toHaveCount(8);
    await p.locator('.admin-security .button.primary').click();
    await expect(p.getByRole('heading', { name: 'Điều hành theo địa bàn' })).toBeVisible();
  } finally {
    await owner.close();
  }
});
