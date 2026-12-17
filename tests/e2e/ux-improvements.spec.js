import { captchaText } from '../../server/src/captcha.js';
import { test, expect } from '@playwright/test';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { field, language, password, openLogin } from './helpers.js';

const summary = (page) => page.locator('.applied-search-summary');
const chips = (page) => summary(page).locator('.search-criterion');

async function filters(page) {
  const toggle = page.getByRole('button', { name: /^(Bộ lọc|Filters)( \(\d+\))?$/ });
  if (await toggle.isVisible()) {
    await toggle.click();
    return page.getByRole('dialog');
  }
  return page.locator('aside.filter-rail');
}

async function closeFilters(page) {
  const dialog = page.getByRole('dialog');
  if (await dialog.isVisible())
    await dialog.getByRole('button', { name: /^(Đóng|Close)$/ }).click();
}

async function seedJob(page) {
  const response = await page.request.get('/api/v1/jobs?pageSize=20');
  expect(response.ok()).toBeTruthy();
  const job = (await response.json()).data.find((item) => item.canApply !== false);
  expect(job, 'test database contains a published, applicable seeded job').toBeTruthy();
  return job;
}

// Seeded job shape with a controlled read-only result set makes pagination independent
// of changing catalog totals. Auth and registration still use the guarded PostgreSQL DB.
async function paginatedSearch(page) {
  const seed = await seedJob(page);
  const requests = [];
  await page.route(/\/api\/v1\/jobs(?:\/map)?\?/, async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    const map = url.pathname.endsWith('/map');
    const currentPage = Number(url.searchParams.get('page') || 1);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [{ ...seed, title: `UX seeded job page ${map ? 1 : currentPage}` }],
        meta: map
          ? { totalMappable: 1, truncated: false, limit: 200 }
          : { total: 41, page: currentPage, pageSize: 20, totalPages: 3 },
      }),
    });
  });
  return requests;
}

async function expectPage(page, number) {
  await expect(
    page.getByRole('link', { name: `UX seeded job page ${number}`, exact: true }),
  ).toBeVisible();
  expect(new URL(page.url()).searchParams.get('page') || '1').toBe(String(number));
}

test.beforeEach(async ({ context }) => {
  await context.route('https://tile.openstreetmap.org/**', (route) => route.abort());
});

test('job application returns to the job after switching login/register and creating a candidate', async ({
  page,
}) => {
  const job = await seedJob(page);
  const destination = `/jobs/${job.id}`;
  await page.goto(destination);
  await page.getByRole('link', { name: 'Đăng nhập để ứng tuyển', exact: true }).click();
  expect(new URL(page.url()).searchParams.get('next')).toBe(destination);
  await page.locator('.auth-switch').getByRole('link', { name: 'Đăng ký', exact: true }).click();
  expect(new URL(page.url()).searchParams.get('next')).toBe(destination);
  await page.locator('.auth-switch').getByRole('link', { name: 'Đăng nhập', exact: true }).click();
  expect(new URL(page.url()).searchParams.get('next')).toBe(destination);
  const challenge = page.waitForResponse((r) => r.url().endsWith('/auth/challenge') && r.ok());
  await page.locator('.auth-switch').getByRole('link', { name: 'Đăng ký', exact: true }).click();
  const email = `ux-return-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@e2e.local`;
  await field(page, 'Họ và tên').fill('UX Candidate Test');
  await field(page, 'Email').fill(email);
  await field(page, 'Mật khẩu').fill(password);
  const puzzle = page.locator('[name=challenge]');
  await expect(puzzle).toBeVisible();
  await puzzle.fill(captchaText((await (await challenge).json()).data.id));
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await expect(page).toHaveURL(/verify-email/);
  await expect(page.getByText(email, { exact: true }).first()).toBeVisible();
  await expect(page.locator('[name=code]')).toHaveValue('');
  await expect(page.getByRole('button', { name: /Gửi lại mã/ })).toBeDisabled();
  await page.reload();
  await page.locator('.demo-inbox summary').click();
  const otp = await page.locator('.demo-inbox strong').innerText();
  await page.locator('[name=code]').fill(otp);
  await page.getByRole('button', { name: 'Xác minh email', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/jobs/${job.id}$`));
  await expect(page.getByRole('button', { name: 'Ứng tuyển', exact: true })).toBeEnabled();
  const user = (await page.request.get('/api/v1/auth/me').then((response) => response.json())).data;
  expect(user.email).toBe(email);
  expect(user.role).toBe('candidate');
});

for (const [name, next] of [
  ['external address', 'https://example.invalid/jobs'],
  ['backslash address', String.raw`/\example.invalid/jobs`],
]) {
  test(`unsafe auth next rejects ${name} in the switch link and after login`, async ({
    page,
    context,
  }) => {
    await context.route('https://example.invalid/**', (route) => route.abort());
    await openLogin(page, `/login?next=${encodeURIComponent(next)}`);
    const switchLink = page
      .locator('.auth-switch')
      .getByRole('link', { name: 'Đăng ký', exact: true });
    const href = new URL(await switchLink.getAttribute('href'), page.url());
    expect(href.pathname).toBe('/register');
    expect(href.searchParams.has('next')).toBe(false);
    await field(page, 'Email').fill('candidate@demo.local');
    await field(page, 'Mật khẩu').fill(password);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await expect(page).toHaveURL('http://localhost:3000/jobs');
    await expect(
      page.getByRole('heading', { name: 'Tìm công việc gần bạn', exact: true }),
    ).toBeVisible();
  });
}

test('applied chips and count ignore drafts; removing a criterion preserves others and resets pagination', async ({
  page,
}, testInfo) => {
  await paginatedSearch(page);
  await page.goto('/jobs?q=applied&workMode=hybrid&employmentType=full_time&page=2');
  await expectPage(page, 2);
  await expect(chips(page)).toHaveCount(3);
  await expect(summary(page)).toContainText('Từ khóa: applied');
  const mobileToggle = page.getByRole('button', { name: 'Bộ lọc (3)', exact: true });
  if (testInfo.project.name.startsWith('mobile')) await expect(mobileToggle).toBeVisible();

  await page.getByLabel('Từ khóa', { exact: true }).fill('unapplied draft');
  const draftFilters = await filters(page);
  await draftFilters.getByLabel('Hình thức làm việc', { exact: true }).selectOption('remote');
  await draftFilters.getByLabel('Lương tối thiểu (VND/tháng)', { exact: true }).fill('12000000');
  await closeFilters(page);
  await expect(chips(page)).toHaveCount(3);
  await expect(summary(page)).toContainText('Hình thức làm việc: Kết hợp');
  await expect(summary(page)).not.toContainText('unapplied draft');
  await expect(summary(page)).not.toContainText('Từ xa');
  if (testInfo.project.name.startsWith('mobile')) await expect(mobileToggle).toBeVisible();

  await summary(page)
    .getByRole('button', { name: 'Xóa tiêu chí: Hình thức làm việc: Kết hợp', exact: true })
    .click();
  await expectPage(page, 1);
  const remaining = new URL(page.url()).searchParams;
  expect(remaining.get('q')).toBe('applied');
  expect(remaining.get('employmentType')).toBe('full_time');
  expect(remaining.has('workMode')).toBe(false);
  expect(remaining.has('salaryMin')).toBe(false);
  await expect(chips(page)).toHaveCount(2);
  if (testInfo.project.name.startsWith('mobile'))
    await expect(page.getByRole('button', { name: 'Bộ lọc (2)', exact: true })).toBeVisible();
  await expect(page.getByLabel('Từ khóa', { exact: true })).toHaveValue('applied');
  const retainedFilters = await filters(page);
  await expect(retainedFilters.getByLabel('Loại công việc', { exact: true })).toHaveValue(
    'full_time',
  );
  await expect(retainedFilters.getByLabel('Hình thức làm việc', { exact: true })).toHaveValue('');
  await expect(
    retainedFilters.getByLabel('Lương tối thiểu (VND/tháng)', { exact: true }),
  ).toHaveValue('');
  await closeFilters(page);
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
  await expectPage(page, 2);
  await summary(page).getByRole('button', { name: 'Xóa bộ lọc', exact: true }).click();
  await expectPage(page, 1);
  expect(new URL(page.url()).search).toBe('');
  await expect(chips(page)).toHaveCount(0);
  if (testInfo.project.name.startsWith('mobile'))
    await expect(page.getByRole('button', { name: 'Bộ lọc', exact: true })).toBeVisible();
  await expect(page.getByLabel('Từ khóa', { exact: true })).toHaveValue('');
});

test('HTML search surfaces related Frontend roles and resets ordering when cleared', async ({
  page,
}) => {
  await page.goto('/jobs');
  const input = page.getByLabel('Từ khóa', { exact: true });
  const sort = page.getByLabel('Sắp xếp', { exact: true });
  await expect(sort).toHaveValue('newest');
  await input.fill('HTML');
  await input.press('Enter');
  await expect(sort).toHaveValue('relevance');
  const related = page.locator('.job-row').filter({ hasText: 'Frontend Developer' }).first();
  await expect(related.locator('.job-related-term')).toHaveText('Liên quan đến frontend');
  await sort.selectOption('newest');
  await expect(sort).toHaveValue('newest');
  await sort.selectOption('relevance');
  await expect(page).toHaveURL(/sort=relevance/);
  await input.fill('');
  await input.press('Enter');
  await expect(sort).toHaveValue('newest');
  await expect(page).not.toHaveURL(/sort=relevance/);
});

test('sort, pagination and vi/en preserve pending edits without changing the applied search', async ({
  page,
}) => {
  const requests = await paginatedSearch(page);
  await page.goto('/jobs?q=applied&workMode=hybrid');
  await expectPage(page, 1);
  await page.getByLabel('Từ khóa', { exact: true }).fill('still drafting');
  const panel = await filters(page);
  await panel.getByLabel('Hình thức làm việc', { exact: true }).selectOption('remote');
  await closeFilters(page);
  await page.getByLabel('Sắp xếp', { exact: true }).selectOption('salary_desc');
  await expect(page).toHaveURL(/sort=salary_desc/);
  await expect(page.getByLabel('Từ khóa', { exact: true })).toHaveValue('still drafting');
  await page.getByRole('button', { name: 'Trang sau', exact: true }).click();
  await expectPage(page, 2);
  await language(page, 'en');
  await expect(page.getByLabel('Keyword', { exact: true })).toHaveValue('still drafting');
  await expect(summary(page)).toContainText('Keyword: applied');
  const englishFilters = await filters(page);
  await expect(englishFilters.getByLabel('Work arrangement', { exact: true })).toHaveValue(
    'remote',
  );
  await closeFilters(page);
  await language(page, 'vi');
  await expect(page.getByLabel('Từ khóa', { exact: true })).toHaveValue('still drafting');
  const latestRequest = requests.filter((url) => url.pathname === '/api/v1/jobs').at(-1);
  expect(latestRequest.searchParams.get('q')).toBe('applied');
  expect(latestRequest.searchParams.get('workMode')).toBe('hybrid');
  expect(latestRequest.searchParams.get('sort')).toBe('salary_desc');
  expect(latestRequest.searchParams.get('page')).toBe('2');
  const finalPanel = await filters(page);
  await expect(finalPanel.getByLabel('Hình thức làm việc', { exact: true })).toHaveValue('remote');
  await finalPanel.getByRole('button', { name: 'Áp dụng bộ lọc', exact: true }).click();
  await expectPage(page, 1);
  const committed = new URL(page.url()).searchParams;
  expect(committed.get('q')).toBe('still drafting');
  expect(committed.get('workMode')).toBe('remote');
  expect(committed.get('sort')).toBe('salary_desc');
});

test('GPS and radius stay private and preserve the applied radius while a translated draft is pending', async ({
  page,
  context,
}) => {
  const requests = await paginatedSearch(page);
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 21.0285, longitude: 105.8542 });
  await page.goto('/jobs');
  const panel = await filters(page);
  await panel.getByRole('button', { name: 'Dùng vị trí hiện tại', exact: true }).click();
  await expect(
    panel.getByText('Vị trí hiện tại · chỉ trong phiên này', { exact: true }),
  ).toBeVisible();
  await panel.getByRole('combobox', { name: 'Bán kính', exact: true }).selectOption('10');
  await panel.getByRole('button', { name: 'Áp dụng bộ lọc', exact: true }).click();
  await expect(summary(page)).toContainText('10 km');
  const pending = await filters(page);
  await pending.getByRole('combobox', { name: 'Bán kính', exact: true }).selectOption('50');
  await pending.getByLabel('Hình thức làm việc', { exact: true }).selectOption('remote');
  await closeFilters(page);
  await language(page, 'en');
  await page.getByLabel('Sort', { exact: true }).selectOption('salary_desc');
  await page.getByRole('button', { name: 'Next page', exact: true }).click();
  await expectPage(page, 2);
  await expect(summary(page)).toContainText('10 km');
  await expect(summary(page)).not.toContainText('50 km');
  const englishPanel = await filters(page);
  await expect(englishPanel.getByRole('combobox', { name: 'Radius', exact: true })).toHaveValue(
    '50',
  );
  await expect(englishPanel.getByLabel('Work arrangement', { exact: true })).toHaveValue('remote');
  await closeFilters(page);
  await language(page, 'vi');
  const url = new URL(page.url());
  expect(url.searchParams.has('lat')).toBe(false);
  expect(url.searchParams.has('lng')).toBe(false);
  expect(url.href).not.toContain('21.0285');
  expect(url.href).not.toContain('105.8542');
  const appliedRequest = requests.filter((item) => item.pathname === '/api/v1/jobs').at(-1);
  expect(appliedRequest.searchParams.get('lat')).toBe('21.0285');
  expect(appliedRequest.searchParams.get('lng')).toBe('105.8542');
  expect(appliedRequest.searchParams.get('radiusKm')).toBe('10');
  expect(appliedRequest.searchParams.has('workMode')).toBe(false);
});

test('demo credentials expose each copy action to keyboard users and announce success or failure in vi/en', async ({
  page,
  context,
}) => {
  await context.addInitScript(() => {
    window.__uxClipboard = { values: [], fail: false };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value) => {
          if (window.__uxClipboard.fail) throw new Error('Controlled clipboard denial');
          window.__uxClipboard.values.push(value);
        },
      },
    });
  });
  await page.goto('/login');
  const panel = page.locator('.demo-panel');
  const emails = ['candidate@demo.local', 'employer@demo.local', 'admin@demo.local'];
  const roles = ['Ứng viên', 'Nhà tuyển dụng', 'Quản trị viên'];
  await expect(panel.locator('.demo-account')).toHaveCount(3);
  for (let index = 0; index < roles.length; index++) {
    await expect(panel.locator('.demo-account').nth(index)).toContainText(emails[index]);
    const copy = panel.getByRole('button', { name: `Sao chép email ${roles[index]}`, exact: true });
    await copy.focus();
    await expect(copy).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(panel.getByRole('status')).toHaveText(`Đã sao chép email ${roles[index]}.`);
  }
  await panel.getByRole('button', { name: 'Sao chép mật khẩu', exact: true }).focus();
  await page.keyboard.press('Space');
  await expect(panel.getByRole('status')).toHaveText('Đã sao chép mật khẩu demo.');
  expect(await page.evaluate(() => window.__uxClipboard.values)).toEqual([...emails, password]);
  await language(page, 'en');
  await panel.getByRole('button', { name: 'Copy Candidate email', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(panel.getByRole('status')).toHaveText('Candidate email copied.');
  await page.evaluate(() => {
    window.__uxClipboard.fail = true;
  });
  await panel.getByRole('button', { name: 'Copy password', exact: true }).click();
  await expect(panel.getByRole('status')).toHaveText(
    'Could not copy automatically. Select and copy the details above.',
  );
  expect(await page.evaluate(() => window.__uxClipboard.values)).toEqual([
    ...emails,
    password,
    emails[0],
  ]);
  await language(page, 'vi');
  await panel.getByRole('button', { name: 'Sao chép mật khẩu', exact: true }).click();
  await expect(panel.getByRole('status')).toHaveText(
    'Không thể sao chép tự động. Hãy chọn và sao chép thông tin bên trên.',
  );
});

test('mobile search brings the first job into view with usable controls and no overflow in vi/en', async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.name.startsWith('mobile'), 'mobile density regression');
  await page.setViewportSize({ width: 390, height: 844 });
  await paginatedSearch(page);
  await page.goto('/jobs');
  for (const locale of ['vi', 'en']) {
    await language(page, locale);
    await page.evaluate(() => window.scrollTo(0, 0));
    const job = page.locator('.job-list .job-row').first();
    await expect(job).toBeVisible();
    const bounds = await job.boundingBox();
    expect(bounds.y, `${locale}: first job begins before the previous 608px position`).toBeLessThan(
      590,
    );
    for (const control of [
      page.getByLabel(locale === 'vi' ? 'Từ khóa' : 'Keyword', { exact: true }),
      page.getByLabel(locale === 'vi' ? 'Khu vực' : 'Area', { exact: true }),
      page.getByRole('button', { name: locale === 'vi' ? 'Tìm kiếm' : 'Search', exact: true }),
      page.getByRole('button', { name: locale === 'vi' ? 'Bộ lọc' : 'Filters', exact: true }),
      page.getByRole('button', { name: locale === 'vi' ? 'Danh sách' : 'List', exact: true }),
      page.getByRole('button', { name: locale === 'vi' ? 'Bản đồ' : 'Map', exact: true }),
      page.getByLabel(locale === 'vi' ? 'Sắp xếp' : 'Sort', { exact: true }),
    ]) {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box.height, `${locale}: primary control height`).toBeGreaterThanOrEqual(44);
      expect(box.width, `${locale}: primary control width`).toBeGreaterThanOrEqual(44);
    }
    const dimensions = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.viewport + 1);
  }
});

test('bounded UX review screenshots', async ({ page }, testInfo) => {
  test.skip(process.env.UX_CAPTURE_QA !== 'true', 'explicit final-build visual QA only');
  const mobile = testInfo.project.name.startsWith('mobile');
  await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 });
  const directory = path.resolve('.local/ux-polish-qa');
  await mkdir(directory, { recursive: true });
  for (const locale of ['vi', 'en']) {
    for (const [name, route] of [
      ['login-context', '/login?next=%2Fjobs%2F10000001-1111-4111-8111-000000000001'],
      ['register-context', '/register?next=%2Fjobs%2F10000001-1111-4111-8111-000000000001'],
      ['jobs-default', '/jobs'],
      ['jobs-applied', '/jobs?q=Frontend&workMode=hybrid'],
    ]) {
      // Visual review uses the unchanged demo dataset. This branch performs only
      // public GET navigation; behavior tests above use the guarded test server.
      await page.goto(`http://localhost:3001${route}`);
      await language(page, locale);
      await expect(page.locator('h1')).toBeVisible();
      if (name.startsWith('jobs')) {
        if (name === 'jobs-applied') await expect(summary(page)).toContainText('Frontend');
        await expect(page.locator('.results-region .loading-state')).toHaveCount(0);
      }
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({
        path: path.join(directory, `${mobile ? 'mobile' : 'desktop'}-${locale}-${name}.png`),
        fullPage: mobile && !name.startsWith('jobs'),
      });
    }
  }
});
