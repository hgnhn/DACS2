import { test, expect } from '@playwright/test';
import { account, field, mutate, randomMobile, verifyCompany } from './helpers.js';
import sharp from 'sharp';

test('Verify a mobile on the profile and export optional sections', async ({ browser }, info) => {
  const { viewport, isMobile, hasTouch } = info.project.use;
  const { page, context } = await account(browser, 'candidate', 'builder', {
    viewport,
    isMobile,
    hasTouch,
  });
  try {
    await mutate(context.request, 'PATCH', '/me/profile', {
      skills: ['SQL'],
      phone: randomMobile(),
    });
    await page.goto('/candidate/profile');
    await page.getByRole('button', { name: 'Gửi mã OTP' }).click();
    const code = page.locator('.apply-otp output');
    await expect(code).toHaveText(/^\d{6}$/);
    await page.getByLabel('Mã OTP', { exact: true }).fill(await code.innerText());
    await page.getByRole('button', { name: 'Xác minh mã' }).click();
    await expect(page.locator('.otp-ok')).toBeVisible();
    await field(page, 'Mục tiêu nghề nghiệp').fill('Phân tích dữ liệu');
    await field(page, 'Hoạt động và tình nguyện').fill('Dạy học miễn phí');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByText('Đã lưu thay đổi.')).toBeVisible();
    await page.reload();
    await expect(page.locator('.otp-ok')).toBeVisible();
    const txt = await (await context.request.get('/api/v1/me/resume/download?format=txt')).text();
    expect(txt).toContain('Phân tích dữ liệu');
    expect(txt).toContain('Dạy học miễn phí');
    await page.locator('.profile-verification').scrollIntoViewIfNeeded();
    await page.screenshot({ path: '.local/resume-qa/' + info.project.name + '-verification.png' });
  } finally {
    await context.close();
  }
});

test('Preview and publish separate company and recruiter images', async ({ browser }, info) => {
  const { viewport, isMobile, hasTouch } = info.project.use;
  const { context, page, email, user } = await account(browser, 'employer', 'images', {
    viewport,
    isMobile,
    hasTouch,
  });
  try {
    const er = context.request;
    const company = await mutate(er, 'POST', '/employer/company', {
      name: 'Nhà vườn mẫu',
      contactEmail: email,
      description: 'Cảnh quan đô thị',
      website: '',
      phone: '0900000001',
    });
    await verifyCompany(browser, er);
    const catalogs = (await (await er.get('/api/v1/catalogs')).json()).data;
    const job = await mutate(er, 'POST', '/employer/jobs', {
      title: 'Tưới nước cho cây',
      description: 'Tưới cây',
      requirements: 'Chăm sóc cây cảnh',
      categoryId: catalogs.categories[0].id,
      cityId: catalogs.cities.find((x) => x.code === 'DN').id,
      workMode: 'onsite',
      lat: 16,
      lng: 108,
      address: 'Đà Nẵng',
      employmentType: 'full_time',
      deadline: '2099-12-31',
    });
    const order = await mutate(er, 'POST', '/payment-orders', { jobId: job.id, plan: 'standard' });
    await mutate(er, 'POST', '/payment-orders/' + order.id + '/simulate', { paid: true });
    await page.goto('/employer/company');
    const buffer = await sharp({
      create: { width: 620, height: 330, channels: 3, background: '#087e79' },
    })
      .png()
      .toBuffer();
    for (const title of ['Logo công ty', 'Ảnh nhà tuyển dụng', 'Ảnh bìa công ty']) {
      const slot = page.getByRole('group', { name: title, exact: true });
      await slot
        .locator('input')
        .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer });
      await expect(slot.locator('img')).toHaveAttribute('src', /^blob:/);
      await slot.getByRole('button', { name: 'Đăng ảnh', exact: true }).click();
      await expect(slot.getByText('Đã đăng ảnh')).toBeVisible();
    }
    await page
      .locator('.company-media')
      .screenshot({ path: '.local/resume-qa/' + info.project.name + '-images.png' });
    const updated = await mutate(er, 'PATCH', '/employer/company', {
      description: 'Cây xanh đô thị',
    });
    expect(updated.images.logo).toBeTruthy();
    for (const path of ['/companies/' + company.id, '/jobs/' + job.id]) {
      await page.goto(path);
      await expect(page.locator('.recruiter-line')).toContainText(user.name);
      await expect(page.locator('.company-monogram.large img')).toHaveJSProperty(
        'naturalWidth',
        420,
      );
      await expect(page.locator('.recruiter-line img')).toHaveJSProperty('naturalWidth', 420);
      if (path.startsWith('/companies/'))
        await expect(page.locator('.company-cover')).toHaveJSProperty('naturalWidth', 1440);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
    }
    await page.goto('/employer/company');
    await page.locator('.media-recruiter').getByRole('button', { name: 'Xóa ảnh' }).click();
    await expect(page.getByText('Đã xóa ảnh')).toBeVisible();
    await page.goto('/jobs/' + job.id);
    await expect(page.locator('.company-monogram.large img')).toBeVisible();
    await expect(page.locator('.recruiter-line')).toHaveCount(0);
  } finally {
    await context.close();
  }
});
