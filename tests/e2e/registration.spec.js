import { test, expect } from '@playwright/test';
import { captchaText } from '../../server/src/captcha.js';
import { field, password } from './helpers.js';

test('login CAPTCHA refreshes after a wrong answer or password and preserves the form', async ({
  page,
}, info) => {
  const refreshed = () =>
    page.waitForResponse((r) => r.url().endsWith('/auth/challenge?action=login') && r.ok());
  const first = refreshed();
  await page.goto('/login');
  const initial = (await (await first).json()).data;
  const input = page.locator('input[name=challenge]:visible');
  const submit = page.getByRole('button', { name: 'Đăng nhập', exact: true });
  await expect(input).toBeVisible();
  await page.screenshot({
    path: '.local/resume-qa/' + info.project.name + '-login-captcha.png',
    fullPage: true,
  });
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
  ).toBeTruthy();
  const email = 'candidate@demo.local';
  await field(page, 'Email').fill(email);
  await field(page, 'Mật khẩu').fill(password);
  await submit.click();
  await expect(page.getByRole('alert')).toContainText('hoàn thành CAPTCHA');
  const second = refreshed();
  await input.fill('000000');
  await submit.click();
  const retry = (await (await second).json()).data;
  expect(retry.id).not.toBe(initial.id);
  await expect(page.getByRole('alert')).toContainText('CAPTCHA sai');
  await expect(input).toHaveValue('');
  await expect(field(page, 'Email')).toHaveValue(email);
  await expect(field(page, 'Mật khẩu')).toHaveValue(password);
  await input.fill(captchaText(retry.id));
  await field(page, 'Mật khẩu').fill('NotThePassword123!');
  const third = refreshed();
  await submit.click();
  const final = (await (await third).json()).data;
  expect(final.id).not.toBe(retry.id);
  await expect(page.getByRole('alert')).toContainText('Email hoặc mật khẩu chưa đúng');
  await field(page, 'Mật khẩu').fill(password);
  await input.fill(captchaText(final.id).toLowerCase());
  await submit.click();
  await expect(page).toHaveURL(/\/jobs$/);
});

test('CAPTCHA retries keep registration details and email verification gates employer access', async ({
  page,
}, info) => {
  const email = 'signup-' + Date.now() + '@e2e.local';
  const challenge = () =>
    page.waitForResponse((r) => r.url().endsWith('/auth/challenge') && r.ok());
  const initial = challenge();
  await page.goto('/register');
  const first = (await (await initial).json()).data;
  expect(first.image.startsWith('data:image/png;base64,')).toBe(true);
  await field(page, 'Họ và tên').fill('Nhà tuyển dụng');
  await page.locator('[name=role]').selectOption('employer');
  await field(page, 'Email').fill(email);
  await field(page, 'Mật khẩu').fill(password);
  const submit = page.getByRole('button', { name: 'Đăng ký', exact: true });
  const capture = (part) =>
    page.screenshot({
      path: '.local/resume-qa/' + info.project.name + '-' + part + '.png',
      fullPage: true,
    });
  await capture('register');
  const input = page.locator('[name=challenge]');
  await input.fill('000000');
  const retry = challenge();
  await submit.click();
  const second = (await (await retry).json()).data;
  expect(second.id).not.toBe(first.id);
  await expect(page.getByRole('alert')).toContainText('CAPTCHA');
  await expect(field(page, 'Email')).toHaveValue(email);
  await expect(input).toHaveValue('');
  await input.fill(captchaText(second.id).toLowerCase());
  await submit.click();
  await expect(page).toHaveURL(/verify-email/);
  const code = page.locator('[name=code]');
  await expect(code).toBeVisible();
  expect((await page.request.get('/api/v1/employer/jobs')).status()).toBe(403);
  await capture('verify');
  await code.fill('000000');
  const confirm = page.getByRole('button', { name: 'Xác minh email', exact: true });
  await confirm.click();
  await expect(page.getByRole('alert')).toContainText('Mã sai');
  await page.locator('.demo-inbox summary').click();
  await code.fill(await page.locator('.demo-inbox strong').innerText());
  await confirm.click();
  await expect(page).toHaveURL(/employer\/jobs$/);
  expect((await page.request.get('/api/v1/employer/jobs')).ok()).toBe(true);
});
