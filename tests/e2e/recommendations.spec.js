import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { loginUI, mutate, account, field } from './helpers.js';
test('a default CV supplies private recommendations without manual tags', async ({
  browser,
}, info) => {
  const { viewport, isMobile, hasTouch } = info.project.use;
  const { page, context } = await account(browser, 'candidate', 'private-cv', {
    viewport,
    isMobile,
    hasTouch,
  });
  try {
    const pdf = await readFile('docs/CV-mau-lam-vuon.pdf');
    await page.goto('/candidate/profile');
    await page.getByRole('button', { name: /Dùng CV có sẵn/ }).click();
    await field(page, 'Tệp CV').setInputFiles({
      name: 'garden.pdf',
      mimeType: 'application/pdf',
      buffer: pdf,
    });
    await page.getByRole('button', { name: 'Tải CV lên', exact: true }).click();
    await page.getByRole('button', { name: 'Dùng CV này để gợi ý việc' }).click();
    await page.getByRole('link', { name: 'Xem việc phù hợp' }).click();
    const group = page.locator('#recommendations');
    await expect(group).toContainText('garden.pdf');
    await expect(group.getByText(/Đã đối chiếu/)).toContainText('Kinh nghiệm làm việc', {
      timeout: 35000,
    });
    await expect(group.getByText(/Đã đối chiếu/)).toContainText('Học vấn');
    await expect(group.getByText(/Đã đối chiếu/)).toContainText('Giới thiệu');
    await expect(
      group.locator('.market-row').filter({ hasText: 'Thợ cắt tỉa cây công viên' }),
    ).toContainText('Khớp từ');
    const p = (await (await context.request.get('/api/v1/me/profile')).json()).data;
    expect(p.skills).toEqual([]);
    expect(p.experience).toBe('');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
  } finally {
    await mutate(context.request, 'PUT', '/me/talent-listing', {
      recommendations: false,
      useProfileMatch: false,
    });
    await context.close();
  }
});
test('scan the active market, test an alert and persist a dismissal', async ({ page }, info) => {
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  await loginUI(page, 'matching@demo.local');
  await page.goto('/candidate/opportunities');
  const req = page.context().request;
  const group = page.locator('#recommendations');
  const ready = group.getByRole('button', { name: 'Quét ngay' });
  await expect(page.locator('[name=matchFrequency]')).toHaveValue('frequent');
  await page.getByRole('link', { name: 'Xem việc phù hợp' }).click();
  await expect(ready).toBeEnabled({ timeout: 30000 });
  const scan = async () => {
    const queued = page.waitForResponse((r) => r.url().endsWith('/recommendations/refresh'));
    await ready.click();
    expect((await queued).status()).toBe(202);
  };
  await scan();
  await expect(group.locator('.scan-time')).toContainText('Lần tới', { timeout: 20000 });
  await expect(
    group.getByRole('link', { name: /tưới nước cho cây|cắt tỉa cây/i }).first(),
  ).toBeVisible({
    timeout: 20000,
  });
  await group.screenshot({ path: '.local/resume-qa/' + info.project.name + '-matches.png' });
  const demo = page.waitForResponse((r) => r.url().endsWith('/recommendations/demo'));
  await group.getByRole('button', { name: 'Thử thông báo' }).click();
  const id = (await (await demo).json()).data.jobId;
  expect(id).toBeTruthy();
  const target = group.locator('a[href="/jobs/' + id + '"]');
  // Alerts rotate across eligible sample jobs, including jobs outside the top 50.
  const vacancy = (await (await req.get('/api/v1/jobs/' + id)).json()).data;
  const route = '/me/recommendations/jobs/' + id + '/dismiss';
  try {
    await page.getByRole('button', { name: 'Thông báo', exact: true }).click();
    const panel = page.locator('#notification-panel');
    const card = panel
      .locator('.feed-item')
      .filter({ has: page.locator('a[href="/jobs/' + id + '"]') });
    await expect(card).toBeVisible();
    await expect(card.locator('.feed-job')).toHaveText(vacancy.title);
    await expect(card.locator('.feed-company')).toHaveText(vacancy.company.name);
    await panel.screenshot({ path: '.local/resume-qa/' + info.project.name + '-alerts.png' });
    await card.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
    await expect(card).toHaveCount(0);
    await expect(target).toHaveCount(0);
    await page.keyboard.press('Escape');
    await scan();
    await page.reload();
    await expect(group.locator('.scan-time')).toContainText('Lần tới', { timeout: 20000 });
    await expect(target).toHaveCount(0);
    await expect(group.locator('.market-row').first()).toBeVisible();
    const another = await mutate(req, 'POST', '/me/recommendations/demo', {});
    expect(another.jobId).toBeTruthy();
    expect(another.jobId).not.toBe(id);
    await page.goto('/notifications');
    await expect(page.locator('.feed-all a[href="/jobs/' + id + '"]')).toHaveCount(0);
    await expect(
      page.locator('.feed-item').filter({ hasText: 'Việc làm phù hợp với bạn' }).first(),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );
    const path = '/jobs/' + another.jobId;
    const link = 'a.feed-summary[href="' + path + '"]';
    const inboxLink = page.locator('.feed-all ' + link);
    const jobTitle = await inboxLink.locator('.feed-job').innerText();
    const companyName = await inboxLink.locator('.feed-company').innerText();
    await page.getByRole('button', { name: 'Thông báo', exact: true }).click();
    await expect(panel.locator('.unread ' + link)).toBeVisible();
    const read = page.waitForResponse(
      (r) => r.request().method() === 'PATCH' && r.url().endsWith('/read'),
    );
    await panel.locator(link).click();
    await expect(page).toHaveURL(path);
    await expect(panel).toBeHidden();
    await expect(page.locator('.job-detail-heading h1')).toHaveText(jobTitle);
    await expect(page.locator('.job-detail-heading .company-link')).toHaveText(companyName);
    expect((await read).ok()).toBe(true);
    await page.goBack();
    await expect(inboxLink).toBeVisible();
    await expect(page.locator('.feed-all .unread ' + link)).toHaveCount(0);
    await inboxLink.click();
    await expect(page).toHaveURL(path);
  } finally {
    await mutate(req, 'DELETE', route, {});
  }
});
