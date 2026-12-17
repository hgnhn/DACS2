import { verifyCompany } from './helpers.js';
import { verifyMobile, randomMobile } from './helpers.js';
import { test, expect } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { account, field, language, mutate } from './helpers.js';
import { samplePdf } from '../fixtures/pdf-documents.mjs';

const options = (info) =>
  Object.fromEntries(
    ['viewport', 'isMobile', 'hasTouch', 'deviceScaleFactor', 'userAgent']
      .filter((key) => info.project.use[key] !== undefined)
      .map((key) => [key, info.project.use[key]]),
  );
const noOverflow = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(
    true,
  );
async function upload(actor, buffer = samplePdf(), name = 'CV-2-pages.pdf') {
  const token = (await (await actor.context.request.get('/api/v1/auth/csrf')).json()).data.token;
  const response = await actor.context.request.post('/api/v1/me/cvs', {
    headers: { 'X-CSRF-Token': token },
    multipart: { file: { name, mimeType: 'application/pdf', buffer } },
  });
  expect(response.ok(), await response.text()).toBe(true);
  return (await response.json()).data;
}
async function rendered(page, text = 'Synthetic CV page 1') {
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('.pdf-render-status')).toHaveText(/Trang đã sẵn sàng|Page ready/);
  await expect(dialog.locator('.textLayer')).toContainText(text);
  await expect
    .poll(
      () =>
        dialog.locator('canvas').evaluate((canvas) => {
          if (!canvas.width || !canvas.height) return false;
          const pixels = canvas
            .getContext('2d')
            .getImageData(0, 0, canvas.width, canvas.height).data;
          return pixels.some((value, index) => index % 4 !== 3 && value < 150);
        }),
      { message: 'real PDF pixels rendered after the viewport settles' },
    )
    .toBe(true);
  for (const control of await dialog.locator('button, select').all()) {
    const box = await control.boundingBox();
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  return dialog;
}

test('ordered skills and private PDF reader preserve snapshots, language and review drafts', async ({
  browser,
}, info) => {
  const candidate = await account(browser, 'candidate', 'skills', options(info));
  const employer = await account(browser, 'employer', 'skills', options(info));
  const errors = [];
  for (const actor of [candidate, employer])
    actor.page.on('pageerror', (e) => errors.push(e.message));
  try {
    const page = candidate.page;
    await page.goto('/candidate/profile');
    const input = page.getByLabel('Thêm kỹ năng', { exact: true });
    for (const skill of ['React', 'SQL', 'C++']) {
      await input.fill(skill);
      await input.press('Enter');
    }
    await input.fill('react');
    await input.press('Enter');
    await expect(page.getByText('Kỹ năng này đã có trong danh sách.')).toBeVisible();
    await input.fill('Giao tiếp');
    await language(page, 'en');
    await expect(page.getByLabel('Add a skill', { exact: true })).toHaveValue('Giao tiếp');
    await page.getByLabel('Add a skill', { exact: true }).press('Enter');
    await language(page, 'vi');
    await page.getByRole('button', { name: 'Đưa SQL lên trước', exact: true }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('.editable-skills .skill-name')).toHaveText([
      'SQL',
      'React',
      'C++',
      'Giao tiếp',
    ]);
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByText('Đã lưu thay đổi.')).toBeVisible();
    await page.reload();
    await expect(page.locator('.editable-skills .skill-name')).toHaveText([
      'SQL',
      'React',
      'C++',
      'Giao tiếp',
    ]);
    const cv = await upload(candidate, samplePdf(2, false, candidate.user));
    await page.reload();
    await page.getByRole('button', { name: /Dùng CV có sẵn/ }).click();
    await expect(page.locator('.cv-quota')).toContainText('1/20');
    await noOverflow(page);

    const catalogs = (await (await employer.context.request.get('/api/v1/catalogs')).json()).data;
    await mutate(employer.context.request, 'POST', '/employer/company', {
      name: 'Skills review demo',
      description: 'Fictional test company',
      website: '',
      contactEmail: employer.email,
      phone: '0900000000',
    });
    await verifyCompany(browser, employer.context.request);
    const job = await mutate(employer.context.request, 'POST', '/employer/jobs', {
      title: 'Frontend skills review',
      description: 'Fictional job',
      requirements: 'React and SQL',
      benefits: 'Training',
      categoryId: catalogs.categories[0].id,
      employmentType: 'full_time',
      workMode: 'remote',
      requiredExperience: 0,
      deadline: '2099-12-31',
      status: 'draft',
    });
    const order = await mutate(employer.context.request, 'POST', '/payment-orders', {
      jobId: job.id,
      plan: 'standard',
    });
    await mutate(employer.context.request, 'POST', '/payment-orders/' + order.id + '/simulate', {
      paid: true,
    });
    const { profileRevision } = (
      await (await candidate.context.request.get('/api/v1/me/profile')).json()
    ).data;
    const phone = randomMobile();
    await verifyMobile(candidate.context.request, phone);
    const application = await mutate(
      candidate.context.request,
      'POST',
      `/jobs/${job.id}/applications`,
      {
        cvId: cv.id,
        reviewedCvId: cv.id,
        contact: { name: candidate.user.name, phone },
        profileRevision,
        coverLetter: 'Fictional private letter',
      },
    );
    await mutate(candidate.context.request, 'PATCH', '/me/profile', {
      skills: ['Changed after applying'],
    });
    const ep = employer.page;
    await ep.goto('/employer/applications');
    const row = ep.locator('.application-row').filter({ hasText: candidate.user.name });
    await expect(row.locator('.job-title')).toHaveText(candidate.user.name);
    // This uploaded fixture has no labelled skills. Never leak unrelated form tags.
    await expect(row.locator('.skills-list')).toHaveCount(0);
    await ep.goto(`/employer/applications/${application.id}`);
    await expect(ep.locator('.candidate-overview .skills-list li')).toHaveCount(0);
    await field(ep, 'Trạng thái').selectOption('reviewing');
    await ep.getByLabel('Lời nhắn', { exact: true }).fill('Review draft stays here');
    await ep.getByRole('button', { name: 'Xem CV', exact: true }).click();
    let dialog = await rendered(ep);
    await dialog.getByRole('button', { name: 'Trang sau', exact: true }).click();
    await rendered(ep, 'Synthetic CV page 2');
    await dialog.getByRole('button', { name: 'Phóng to', exact: true }).click();
    await dialog.getByRole('combobox', { name: 'Ngôn ngữ', exact: true }).selectOption('en');
    await expect(dialog).toContainText('125%');
    await expect(dialog).toContainText('Page 2');
    await expect(dialog.getByRole('button', { name: 'Next page', exact: true })).toBeDisabled();
    await noOverflow(ep);
    await ep.keyboard.press('Escape');
    await expect(ep.getByLabel('Message', { exact: true })).toHaveValue('Review draft stays here');
    await expect(ep.getByRole('button', { name: 'View CV', exact: true })).toBeFocused();
    await language(ep, 'vi');

    if (process.env.PDF_FEATURE_CAPTURE === 'true') {
      const directory = path.resolve('.local/skills-preview-qa');
      await mkdir(directory, { recursive: true });
      for (const locale of ['vi', 'en']) {
        await language(page, locale);
        await page.screenshot({
          path: path.join(directory, `${info.project.name}-${locale}-profile.png`),
          fullPage: true,
        });
        await ep.goto('/employer/applications');
        await language(ep, locale);
        await expect(ep.locator('.application-row')).toBeVisible();
        await ep.screenshot({
          path: path.join(directory, `${info.project.name}-${locale}-applicants.png`),
          fullPage: true,
        });
        await ep.goto(`/employer/applications/${application.id}`);
        await expect(ep.locator('.candidate-overview')).toBeVisible();
        await ep.screenshot({
          path: path.join(directory, `${info.project.name}-${locale}-detail.png`),
          fullPage: true,
        });
        await ep
          .getByRole('button', { name: locale === 'vi' ? 'Xem CV' : 'View CV', exact: true })
          .click();
        await rendered(ep);
        await ep.screenshot({
          path: path.join(directory, `${info.project.name}-${locale}-pdf.png`),
          fullPage: true,
        });
        await ep.keyboard.press('Escape');
      }
      await language(ep, 'vi');
    }
    await ep.getByRole('button', { name: 'Xem CV', exact: true }).click();
    await rendered(ep);
    await mutate(
      candidate.context.request,
      'PATCH',
      `/me/applications/${application.id}/withdraw`,
      { expectedStatus: 'submitted' },
    );
    await ep.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect(ep.getByRole('dialog')).toContainText('CV không còn khả dụng');
    await expect(ep.getByRole('dialog').locator('canvas')).toBeHidden();
    expect(
      await ep
        .getByRole('dialog')
        .locator('canvas')
        .evaluate((canvas) => canvas.width),
    ).toBe(0);
    await expect(ep.getByRole('dialog').locator('.textLayer')).toBeEmpty();
    const denied = await employer.context.request.get(
      `/api/v1/employer/applications/${application.id}/cv`,
    );
    expect(denied.status()).toBe(404);
    const historical = (
      await (
        await employer.context.request.get(`/api/v1/employer/applications/${application.id}`)
      ).json()
    ).data;
    expect(historical).not.toHaveProperty('candidateSnapshot');
    await ep.keyboard.press('Escape');
    await ep.reload();
    await expect(ep.locator('.candidate-overview')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    await candidate.context.close();
    await employer.context.close();
  }
});

test('CV reader handles one page, scans, password, corruption, network and access errors', async ({
  browser,
}, info) => {
  const candidate = await account(browser, 'candidate', 'pdf-errors', options(info));
  try {
    const cv = await upload(candidate, samplePdf(1), 'One-page.pdf');
    await mutate(candidate.context.request, 'PUT', '/me/profile/source', { cvId: cv.id });
    const page = candidate.page;
    await page.goto('/candidate/profile');
    const target = `**/api/v1/me/cvs/${cv.id}/download`;
    // First-open library failures also stay inside the dialog.
    await page.route('**/assets/PdfPreview-*.js', (route) => route.abort());
    await page.getByRole('button', { name: 'Xem CV', exact: true }).click();
    await expect(page.getByRole('dialog')).toContainText('Không kết nối được máy chủ');
    await page.keyboard.press('Escape');
    await page.unroute('**/assets/PdfPreview-*.js');
    await page.reload();
    await page.getByRole('button', { name: 'Xem CV', exact: true }).click();
    await rendered(page);
    await expect(page.getByRole('button', { name: 'Trang sau', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    // A slow response from a closed viewer cannot render into the next viewer.
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let requested;
    const seen = new Promise((resolve) => {
      requested = resolve;
    });
    await page.route(
      target,
      async (route) => {
        requested();
        await gate;
        await route
          .fulfill({ status: 200, contentType: 'application/pdf', body: samplePdf(2) })
          .catch(() => {});
      },
      { times: 1 },
    );
    await page.getByRole('button', { name: 'Xem CV', exact: true }).click();
    await seen;
    await page.keyboard.press('Escape');
    release();
    await page.getByRole('button', { name: 'Xem CV', exact: true }).click();
    await rendered(page);
    await expect(page.getByRole('button', { name: 'Trang sau', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');
    for (const [name, response, message] of [
      [
        'scan',
        { status: 200, contentType: 'application/pdf', body: samplePdf(1, true) },
        'Trang này không có lớp chữ',
      ],
      [
        'password',
        {
          status: 200,
          contentType: 'application/pdf',
          body: await readFile('tests/fixtures/password-cv.pdf'),
        },
        'PDF được bảo vệ bằng mật khẩu',
      ],
      [
        'corrupt',
        { status: 200, contentType: 'application/pdf', body: Buffer.from('%PDF-1.7\ninvalid pdf') },
        'Không đọc được PDF này',
      ],
      [
        'missing',
        {
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'FILE_UNAVAILABLE' } }),
        },
        'CV không còn khả dụng',
      ],
      [
        'session',
        {
          status: 401,
          contentType: 'application/json',
          body: JSON.stringify({ error: { code: 'AUTH_REQUIRED' } }),
        },
        'Phiên đăng nhập đã kết thúc',
      ],
      ['network', null, 'Không kết nối được máy chủ'],
    ]) {
      await page.route(target, (route) => (response ? route.fulfill(response) : route.abort()));
      await page.getByRole('button', { name: 'Xem CV', exact: true }).click();
      await expect(page.getByRole('dialog')).toContainText(message);
      if (name === 'scan') await expect(page.getByRole('dialog').locator('canvas')).toBeVisible();
      await page.keyboard.press('Escape');
      await page.unroute(target);
    }
    // No stale failure or render task survives a closed viewer.
    await page.getByRole('button', { name: 'Xem CV', exact: true }).click();
    await rendered(page);
    await page.keyboard.press('Escape');
  } finally {
    await candidate.context.close();
  }
});
