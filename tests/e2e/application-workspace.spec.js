import { verifyMobile, randomMobile, verifyCompany } from './helpers.js';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import pg from 'pg';
import { field, language, mutate, password } from './helpers.js';
import { samplePdf } from '../fixtures/pdf-documents.mjs';

const pdf = { name: 'workspace-cv.pdf', mimeType: 'application/pdf', buffer: samplePdf(1) };
const viewport = (info) =>
  Object.fromEntries(
    ['viewport', 'isMobile', 'hasTouch', 'deviceScaleFactor', 'userAgent']
      .filter((key) => info.project.use[key] !== undefined)
      .map((key) => [key, info.project.use[key]]),
  );

let database;
let passwordHash;
test.beforeAll(async () => {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (
    !connectionString ||
    !decodeURIComponent(new URL(connectionString).pathname).endsWith('_test')
  ) {
    throw new Error('Workspace fixtures require a separate _test database');
  }
  database = new pg.Pool({ connectionString });
  passwordHash = await argon2.hash(password);
});
test.afterAll(async () => database?.end());

async function account(browser, role, prefix, options) {
  // Account creation is covered in auth E2E. These fixtures do not spend its registration quota.
  const email = `${prefix}-${randomUUID()}@e2e.local`;
  await database.query(
    'INSERT INTO users(email,name,role,password_hash,verified_at) VALUES($1,$2,$3,$4,now())',
    [email, `E2E ${role}`, role, passwordHash],
  );
  const context = await browser.newContext({ ...options, baseURL: 'http://localhost:3000' });
  try {
    await context.route('https://tile.openstreetmap.org/**', (route) => route.abort());
    await mutate(context.request, 'POST', '/auth/login', { email, password });
    return { context, page: await context.newPage(), email };
  } catch (error) {
    await context.close();
    throw error;
  }
}

test('profile and job drafts warn before leaving, and archived CVs can be used again', async ({
  browser,
}, info) => {
  const candidate = await account(browser, 'candidate', 'workspace', viewport(info));
  const employer = await account(browser, 'employer', 'workspace', viewport(info));
  try {
    const { page } = candidate;
    await page.goto('/candidate/profile');
    await field(page, 'Thêm kỹ năng').fill('SQL');
    await field(page, 'Thêm kỹ năng').press('Enter');
    await language(page, 'en');
    await page.getByRole('link', { name: 'Saved jobs' }).last().click();
    const warning = page.getByRole('dialog', { name: 'Unsaved changes' });
    await expect(warning).toBeVisible();
    await expect(warning).toHaveCSS('overflow', 'auto');
    if (process.env.WORKSPACE_CAPTURE)
      await page.screenshot({ path: info.outputPath('unsaved.png') });
    await warning.getByRole('button', { name: 'Keep editing' }).click();
    await expect(page.locator('.editable-skills')).toContainText('SQL');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Changes saved.', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'Saved jobs' }).last().click();
    await expect(page).toHaveURL(/\/candidate\/saved$/);
    await page.goBack();

    await page.getByRole('button', { name: /Use an existing CV/ }).click();
    await field(page, 'CV file').setInputFiles(pdf);
    const beforeUnload = await page.evaluate(() => {
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    });
    expect(beforeUnload).toBe(true);
    await page.getByRole('button', { name: 'Upload CV' }).click();
    const cv = page.locator('.cv-item').filter({ hasText: pdf.name });
    await cv.getByRole('button', { name: 'Archive', exact: true }).click();
    await cv.getByRole('button', { name: 'Restore CV' }).click();
    await expect(page.getByText('CV restored.')).toBeVisible();
    await expect(cv.getByRole('button', { name: 'Archive', exact: true })).toBeVisible();
    const stored = (await (await candidate.context.request.get('/api/v1/me/cvs')).json()).data[0];
    expect(stored.archived).toBe(false);

    const ep = employer.page;
    await mutate(employer.context.request, 'POST', '/employer/company', {
      name: 'Công ty lưu bản nháp',
      description: 'Dữ liệu mẫu',
      website: '',
      contactEmail: employer.email,
      phone: '0900000000',
    });
    await ep.goto('/employer/jobs');
    await ep.getByRole('link', { name: /Tạo tin|Đăng tin/ }).click();
    await field(ep, 'Chức danh tuyển dụng').fill('Tin đang soạn');
    await ep.evaluate(() => history.back());
    const jobWarning = ep.getByRole('dialog', { name: 'Thay đổi chưa lưu' });
    await expect(jobWarning).toBeVisible();
    await jobWarning.getByRole('button', { name: 'Tiếp tục chỉnh sửa' }).click();
    await expect(field(ep, 'Chức danh tuyển dụng')).toHaveValue('Tin đang soạn');
    await ep.getByRole('button', { name: 'Lưu bản nháp' }).click();
    await expect(ep).toHaveURL(/\/employer\/jobs\/[^/]+\/edit$/);
    await field(ep, 'Chức danh tuyển dụng').fill('Sẽ bỏ thay đổi này');
    await ep.locator('.back-link').click();
    await jobWarning.getByRole('button', { name: 'Bỏ thay đổi và rời trang' }).click();
    await expect(ep).toHaveURL(/\/employer\/jobs$/);
    await expect(ep.getByRole('link', { name: 'Tin đang soạn', exact: true })).toBeVisible();
  } finally {
    await candidate.context.close();
    await employer.context.close();
  }
});

test('employer can select the 51st posting, search snapshots and return to the same list page', async ({
  browser,
}, info) => {
  const employer = await account(browser, 'employer', 'applicant-filters', viewport(info));
  const candidates = await Promise.all([
    account(browser, 'candidate', 'applicant-filters', viewport(info)),
    account(browser, 'candidate', 'applicant-filters', viewport(info)),
  ]);
  try {
    const request = employer.context.request;
    const catalogs = (await (await request.get('/api/v1/catalogs')).json()).data;
    await mutate(request, 'POST', '/employer/company', {
      name: 'Công ty kiểm thử bộ lọc',
      description: 'Dữ liệu mẫu',
      website: '',
      contactEmail: employer.email,
      phone: '0900000000',
    });
    await verifyCompany(browser, request);
    const job = await mutate(request, 'POST', '/employer/jobs', {
      title: 'Tin thứ 51',
      description: 'Dữ liệu mẫu',
      requirements: 'C++',
      benefits: 'Đào tạo',
      categoryId: catalogs.categories[0].id,
      employmentType: 'full_time',
      workMode: 'remote',
      requiredExperience: 0,
      deadline: '2099-12-31',
      status: 'draft',
    });
    const order = await mutate(request, 'POST', '/payment-orders', {
      jobId: job.id,
      plan: 'standard',
    });
    await mutate(request, 'POST', '/payment-orders/' + order.id + '/simulate', { paid: true });
    for (let i = 1; i <= 50; i++) {
      await mutate(request, 'POST', '/employer/jobs', { title: `Tin nháp ${i}` });
    }
    const applications = [];
    const names = ['Nguyễn Giao An', 'Nguyễn Giao Linh'];
    for (const [index, candidate] of candidates.entries()) {
      const cr = candidate.context.request;
      const phone = randomMobile();
      await verifyMobile(cr, phone);
      await mutate(cr, 'PATCH', '/me/profile', {
        name: names[index],
        phone,
        skills: ['Thiết kế', 'C++'],
      });
      applications.push(await mutate(cr, 'POST', `/jobs/${job.id}/applications`, { cvId: null }));
      await mutate(cr, 'PATCH', '/me/profile', { name: 'Tên sau khi nộp', skills: ['SQL'] });
    }
    const { page } = employer;
    await page.goto('/notifications');
    await page.getByRole('button', { name: 'Thông báo', exact: true }).click();
    const notification = (scope, index) =>
      page.locator(`${scope} a[href="/employer/applications/${applications[index].id}"]`);
    for (const scope of ['.feed-all', '#notification-panel']) {
      for (const [index, name] of names.entries()) {
        const alert = notification(scope, index);
        await expect(alert.locator('strong')).toHaveText(name);
        await expect(alert.locator('.feed-job')).toHaveText(job.title);
      }
    }
    await page.goto('/employer/applications?pageSize=1');
    const select = page.getByLabel('Tin tuyển dụng', { exact: true });
    const jobPager = page.getByRole('navigation', { name: /Danh sách tin tuyển dụng/ });
    await expect(select.locator(`option[value="${job.id}"]`)).toHaveCount(0);
    await jobPager.getByRole('button', { name: 'Trang sau' }).click();
    await select.selectOption(job.id);
    await page.getByLabel('Trạng thái', { exact: true }).selectOption('submitted');
    await page.getByLabel('Tên hoặc kỹ năng ứng viên').fill('thiet ke');
    await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
    await expect(page.locator('.application-row')).toHaveCount(1);
    await expect(page.locator('.application-row')).toContainText('Nguyễn Giao');
    await page
      .getByRole('navigation', { name: 'Trang 1 / 2', exact: true })
      .getByRole('button', { name: 'Trang sau' })
      .click();
    await expect(page).toHaveURL(/page=2/);
    if (process.env.WORKSPACE_CAPTURE)
      await page.screenshot({ path: info.outputPath('applicant-filters.png') });
    const original = new URL(page.url()).search;
    await page.locator('.application-row .job-title').click();
    await page.locator('.back-link').click();
    await expect.poll(() => new URL(page.url()).search).toBe(original);
    await expect(select).toHaveValue(job.id);
    await expect(select.locator('option:checked')).toHaveText(job.title);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
      true,
    );

    await mutate(
      candidates[0].context.request,
      'PATCH',
      `/me/applications/${applications[0].id}/withdraw`,
      { expectedStatus: 'submitted' },
    );
    await page.goto('/notifications');
    await expect(notification('.feed-all', 0)).toContainText(job.title);
    await expect(notification('.feed-all', 0)).not.toContainText(names[0]);
    await expect(notification('.feed-all', 1)).toContainText(names[1]);
    const find = async (q) => {
      const result = await request.get(
        `/api/v1/employer/applications?jobId=${job.id}&q=${encodeURIComponent(q)}`,
      );
      expect(result.ok()).toBe(true);
      return (await result.json()).data;
    };
    expect((await find('nguyen giao')).map(({ id }) => id)).toEqual([applications[1].id]);
    expect((await find('C++')).map(({ id }) => id)).toEqual([applications[1].id]);
    expect(await find('SQL')).toEqual([]);
    expect(await find('%')).toEqual([]);
  } finally {
    await employer.context.close();
    await Promise.all(candidates.map(({ context }) => context.close()));
  }
});
