import { test, expect } from '@playwright/test';
import path from 'node:path';
import { account, mutate, loginUI, language, visibleFilters, field } from './helpers.js';
const pdf = path.resolve('tests/fixtures/sample-cv.pdf');
const options = (info) =>
  Object.fromEntries(
    ['viewport', 'isMobile', 'hasTouch', 'deviceScaleFactor', 'userAgent']
      .filter((key) => info.project.use[key] !== undefined)
      .map((key) => [key, info.project.use[key]]),
  );
test.beforeEach(async ({ context }) => {
  // Map behavior is exercised without depending on third-party tile availability.
  await context.route('https://tile.openstreetmap.org/**', (route) => route.abort());
});

test('vi/en giữ hồ sơ, PDF đã chọn, draft tin và bộ lọc', async ({ browser, page }, testInfo) => {
  const candidate = await account(browser, 'candidate', 'language', options(testInfo));
  const employer = await account(browser, 'employer', 'language', options(testInfo));
  try {
    await candidate.page.goto('/candidate/profile');
    await candidate.page
      .getByLabel('Giới thiệu bản thân', { exact: true })
      .fill('Draft tiếng Việt giữ nguyên');
    await field(candidate.page, 'CV PDF').setInputFiles(pdf);
    await language(candidate.page, 'en');
    await expect(candidate.page.getByLabel('About you', { exact: true })).toHaveValue(
      'Draft tiếng Việt giữ nguyên',
    );
    expect(await field(candidate.page, 'PDF CV').evaluate((input) => input.files[0]?.name)).toBe(
      'sample-cv.pdf',
    );
    await expect(
      candidate.page.getByRole('heading', { name: 'Profile & CVs', exact: true }),
    ).toBeVisible();
    await candidate.page.reload();
    await expect(candidate.page.locator('html')).toHaveAttribute('lang', 'en');
    expect(
      (await candidate.context.request.get('/api/v1/auth/me').then((r) => r.json())).data.id,
    ).toBe(candidate.user.id);

    await employer.page.goto('/employer/jobs/new');
    await employer.page
      .getByRole('textbox', { name: 'Chức danh tuyển dụng', exact: true })
      .fill('Bản nháp không bị dịch');
    await employer.page.getByLabel('Mô tả công việc', { exact: true }).fill('Nội dung chưa gửi');
    await language(employer.page, 'en');
    await expect(
      employer.page.getByRole('textbox', { name: 'Job title', exact: true }),
    ).toHaveValue('Bản nháp không bị dịch');
    await expect(employer.page.getByLabel('Job description', { exact: true })).toHaveValue(
      'Nội dung chưa gửi',
    );

    await page.goto('/jobs');
    await page.getByLabel('Từ khóa', { exact: true }).fill('Frontend');
    const filters = await visibleFilters(page, testInfo);
    await filters.getByLabel('Hình thức làm việc', { exact: true }).selectOption('hybrid');
    await filters.getByRole('button', { name: 'Áp dụng bộ lọc', exact: true }).click();
    await expect(page).toHaveURL(/workMode=hybrid/);
    await language(page, 'en');
    await expect(page.getByLabel('Keyword', { exact: true })).toHaveValue('Frontend');
    await expect(page).toHaveURL(/workMode=hybrid/);
    await language(page, 'vi');
    const retainedFilters = await visibleFilters(page, testInfo);
    await expect(retainedFilters.getByLabel('Hình thức làm việc', { exact: true })).toHaveValue(
      'hybrid',
    );
  } finally {
    await candidate.context.close();
    await employer.context.close();
  }
});

test('ba vai trò: publish, CV, apply, reviewing, withdraw riêng tư, hide và block', async ({
  browser,
}, testInfo) => {
  const employer = await account(browser, 'employer', 'flow', options(testInfo));
  const candidate = await account(browser, 'candidate', 'flow', options(testInfo));
  const admin = await browser.newContext({
    ...options(testInfo),
    baseURL: 'http://localhost:3000',
  });
  const adminPage = await admin.newPage();
  const title = `E2E tuyển dụng ${Date.now()}`;
  try {
    await mutate(employer.context.request, 'POST', '/employer/company', {
      name: 'Công ty E2E minh họa',
      description: 'Công ty giả để kiểm tra luồng tuyển dụng.',
      website: '',
      contactEmail: employer.email,
      phone: '0900000000',
    });
    await employer.page.goto('/employer/jobs/new');
    await employer.page
      .getByRole('textbox', { name: 'Chức danh tuyển dụng', exact: true })
      .fill(title);
    await employer.page
      .getByLabel('Mô tả công việc', { exact: true })
      .fill('Nội dung job được chụp lúc ứng tuyển.');
    await employer.page
      .getByLabel('Yêu cầu', { exact: true })
      .fill('Kỹ năng giao tiếp và học hỏi.');
    await employer.page.getByLabel('Quyền lợi', { exact: true }).fill('Thông tin minh họa.');
    await employer.page.getByLabel('Ngành nghề', { exact: true }).selectOption({ index: 1 });
    await employer.page.getByLabel('Hình thức làm việc', { exact: true }).selectOption('remote');
    await employer.page
      .getByLabel('Hạn nộp', { exact: true })
      .fill(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    const created = employer.page.waitForResponse(
      (response) =>
        response.url().endsWith('/api/v1/employer/jobs') && response.request().method() === 'POST',
    );
    await employer.page.getByRole('button', { name: 'Lưu bản nháp', exact: true }).click();
    const jobResponse = await created;
    expect(jobResponse.status()).toBe(201);
    const job = (await jobResponse.json()).data;
    await expect(employer.page).toHaveURL(new RegExp(`/employer/jobs/${job.id}/edit`));
    const published = employer.page.waitForResponse((response) =>
      response.url().endsWith(`/jobs/${job.id}/status`),
    );
    await employer.page.getByRole('button', { name: 'Đăng tin', exact: true }).click();
    expect((await published).status()).toBe(200);

    await candidate.page.goto('/candidate/profile');
    await field(candidate.page, 'CV PDF').setInputFiles(pdf);
    await candidate.page.getByRole('button', { name: 'Tải CV lên', exact: true }).click();
    await expect(
      candidate.page.getByRole('heading', { name: 'sample-cv.pdf', exact: true }),
    ).toBeVisible();
    await candidate.page.goto(`/jobs/${job.id}`);
    await candidate.page.getByRole('button', { name: 'Ứng tuyển', exact: true }).click();
    await field(candidate.page.getByRole('dialog'), 'Chọn CV').selectOption({
      label: 'sample-cv.pdf',
    });
    await candidate.page
      .getByRole('dialog')
      .getByLabel('Lời nhắn ứng tuyển', { exact: true })
      .fill('Lời nhắn riêng tư E2E');
    const applied = candidate.page.waitForResponse((response) =>
      response.url().endsWith(`/jobs/${job.id}/applications`),
    );
    await candidate.page.getByRole('button', { name: 'Gửi hồ sơ', exact: true }).click();
    const appResponse = await applied;
    expect(appResponse.status()).toBe(201);
    const application = (await appResponse.json()).data;
    await expect(
      candidate.page.getByRole('status').filter({ hasText: 'Đã gửi hồ sơ thành công.' }),
    ).toBeVisible();

    await employer.page.goto(`/employer/applications/${application.id}`);
    await expect(employer.page.getByText(candidate.email, { exact: true })).toBeVisible();
    const download = employer.page.waitForEvent('download');
    await employer.page.getByRole('button', { name: 'Tải xuống', exact: true }).click();
    expect((await download).suggestedFilename()).toBe('sample-cv.pdf');
    await field(employer.page, 'Trạng thái').selectOption('reviewing');
    await employer.page
      .getByLabel('Lời nhắn', { exact: true })
      .fill('Nhà tuyển dụng đã xem hồ sơ E2E');
    const reviewed = employer.page.waitForResponse((response) =>
      response.url().endsWith(`/applications/${application.id}/status`),
    );
    await employer.page.getByRole('button', { name: 'Cập nhật trạng thái', exact: true }).click();
    expect((await reviewed).status()).toBe(200);

    await candidate.page.goto(`/candidate/applications/${application.id}`);
    await expect(
      candidate.page.getByText('Nhà tuyển dụng đã xem hồ sơ E2E', { exact: true }),
    ).toBeVisible();
    await candidate.page.getByRole('button', { name: 'Rút hồ sơ', exact: true }).click();
    const withdrawn = candidate.page.waitForResponse((response) =>
      response.url().endsWith(`/applications/${application.id}/withdraw`),
    );
    await candidate.page.getByRole('button', { name: 'Xác nhận rút hồ sơ', exact: true }).click();
    expect((await withdrawn).status()).toBe(200);
    await employer.page.reload();
    await expect(
      employer.page.getByText(
        'Ứng viên đã rút hồ sơ. Thông tin cá nhân và CV không còn khả dụng.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(employer.page.getByText(candidate.email, { exact: true })).toHaveCount(0);
    await expect(employer.page.getByRole('button', { name: 'Tải xuống', exact: true })).toHaveCount(
      0,
    );
    const metadata = (
      await employer.context.request
        .get(`/api/v1/employer/applications/${application.id}`)
        .then((r) => r.json())
    ).data;
    for (const key of [
      'cv',
      'cvId',
      'candidateId',
      'candidateSnapshot',
      'jobSnapshot',
      'coverLetter',
      'events',
    ])
      expect(metadata).not.toHaveProperty(key);
    expect(
      (
        await employer.context.request.get(`/api/v1/employer/applications/${application.id}/cv`)
      ).status(),
    ).toBe(404);
    expect(
      (
        await candidate.context.request
          .get(`/api/v1/me/applications/${application.id}`)
          .then((r) => r.json())
      ).data.coverLetter,
    ).toBe('Lời nhắn riêng tư E2E');

    await loginUI(adminPage, 'admin@demo.local');
    await adminPage.goto('/admin/jobs');
    await adminPage
      .locator('article')
      .filter({ has: adminPage.getByRole('heading', { name: title, exact: true }) })
      .getByRole('button', { name: 'Ẩn tin', exact: true })
      .click();
    await field(adminPage.getByRole('dialog'), 'Lý do quản trị').fill('Kiểm tra ẩn tin E2E');
    const hidden = adminPage.waitForResponse((response) =>
      response.url().endsWith(`/jobs/${job.id}/moderation`),
    );
    await adminPage
      .getByRole('dialog')
      .getByRole('button', { name: 'Xác nhận', exact: true })
      .click();
    expect((await hidden).status()).toBe(200);
    expect((await candidate.context.request.get(`/api/v1/jobs/${job.id}`)).status()).toBe(404);

    await adminPage.goto('/admin/users');
    await adminPage
      .getByRole('row')
      .filter({ has: adminPage.getByRole('cell', { name: candidate.email, exact: true }) })
      .getByRole('button', { name: 'Khóa tài khoản', exact: true })
      .click();
    await field(adminPage.getByRole('dialog'), 'Lý do quản trị').fill(
      'Kiểm tra hủy quyền session E2E',
    );
    const blocked = adminPage.waitForResponse((response) =>
      response.url().endsWith(`/users/${candidate.user.id}/status`),
    );
    await adminPage
      .getByRole('dialog')
      .getByRole('button', { name: 'Xác nhận', exact: true })
      .click();
    expect((await blocked).status()).toBe(200);
    expect(
      (await candidate.context.request.get('/api/v1/auth/me').then((r) => r.json())).data,
    ).toBeNull();
  } finally {
    await employer.context.close();
    await candidate.context.close();
    await admin.close();
  }
});

test('GPS tạm không ở URL; điểm thủ công chia sẻ được; giao diện không tràn ngang', async ({
  page,
  context,
}, testInfo) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 21.0285, longitude: 105.8542 });
  await page.goto('/jobs');
  const filters = await visibleFilters(page, testInfo);
  await filters.getByRole('button', { name: 'Dùng vị trí hiện tại', exact: true }).click();
  await expect(
    filters.getByText('Vị trí hiện tại · chỉ trong phiên này', { exact: true }),
  ).toBeVisible();
  await filters.getByRole('button', { name: 'Áp dụng bộ lọc', exact: true }).click();
  const url = new URL(page.url());
  expect(url.searchParams.has('lat')).toBe(false);
  expect(url.searchParams.has('lng')).toBe(false);
  // Confirming the existing GPS point is not a manual location change.
  const gpsFilters = await visibleFilters(page, testInfo);
  await gpsFilters.getByRole('button', { name: 'Chọn điểm trên bản đồ', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Chọn điểm trên bản đồ', exact: true })
    .getByRole('button', { name: 'Xác nhận', exact: true })
    .click();
  await gpsFilters.getByRole('button', { name: 'Áp dụng bộ lọc', exact: true }).click();
  expect(new URL(page.url()).searchParams.has('lat')).toBe(false);
  expect(new URL(page.url()).searchParams.has('lng')).toBe(false);
  await language(page, 'en');
  await expect(
    page.getByRole('heading', { name: 'Find work close to you', exact: true }),
  ).toBeVisible();
  await language(page, 'vi');
  const currentFilters = await visibleFilters(page, testInfo);
  await currentFilters.getByRole('button', { name: 'Chọn điểm trên bản đồ', exact: true }).click();
  const locationDialog = page.getByRole('dialog', { name: 'Chọn điểm trên bản đồ', exact: true });
  await locationDialog.getByLabel('Vĩ độ', { exact: true }).fill('16.0544');
  await locationDialog.getByLabel('Kinh độ', { exact: true }).fill('108.2022');
  await locationDialog.getByRole('button', { name: 'Dùng tọa độ', exact: true }).click();
  await locationDialog.getByRole('button', { name: 'Xác nhận', exact: true }).click();
  await currentFilters.getByRole('button', { name: 'Áp dụng bộ lọc', exact: true }).click();
  await expect(page).toHaveURL(/lat=16.0544/);
  await expect(page).toHaveURL(/lng=108.2022/);
  const dimensions = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.viewport + 1);
  await context.clearPermissions();
  const deniedFilters = await visibleFilters(page, testInfo);
  // A deterministic denial does not depend on the browser permission prompt.
  await page.evaluate(() => {
    navigator.geolocation.getCurrentPosition = (_success, error) =>
      error({ code: 1, message: 'Denied for test' });
  });
  await deniedFilters.getByRole('button', { name: 'Dùng vị trí hiện tại', exact: true }).click();
  await expect(
    deniedFilters.getByText(
      'Không lấy được vị trí. Hãy chọn một điểm trên bản đồ hoặc nhập tọa độ.',
      { exact: true },
    ),
  ).toBeVisible();
});
