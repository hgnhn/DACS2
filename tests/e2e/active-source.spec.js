import { test, expect } from '@playwright/test';
import { account, field, mutate } from './helpers.js';
import { samplePdf } from '../fixtures/pdf-documents.mjs';
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';

test('bell opens in place and profile sends a single selected document', async ({
  browser,
}, info) => {
  const { viewport, isMobile, hasTouch } = info.project.use;
  const { page, context, user } = await account(browser, 'candidate', 'active', {
    viewport,
    isMobile,
    hasTouch,
  });
  const snap = (name) =>
    page.screenshot({ path: '.local/resume-qa/' + info.project.name + '-' + name + '.png' });
  try {
    await mutate(context.request, 'PATCH', '/me/profile', {
      phone: '0901234567',
      skills: ['SQL', 'React'],
    });
    await page.goto('/candidate/profile');
    const bell = page.getByRole('button', { name: 'Thông báo', exact: true }),
      panel = page.locator('#notification-panel');
    await expect(page.getByLabel('Giới thiệu bản thân')).toBeVisible();
    await expect(field(page, 'Tệp CV')).toBeHidden();
    await bell.click();
    await expect(panel).toContainText('Bạn chưa có thông báo');
    await expect(page).toHaveURL(/candidate\/profile$/);
    await snap('panel');
    await page.keyboard.press('Escape');
    await expect(panel).toBeHidden();
    await bell.click();
    await panel.getByRole('link', { name: 'Xem chi tiết' }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await page.goBack();
    const png = await sharp({
      create: { width: 200, height: 240, channels: 3, background: '#087E79' },
    })
      .png()
      .toBuffer();
    await page
      .getByLabel('Tải ảnh chân dung')
      .setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: png });
    await expect(page.getByAltText('Ảnh chân dung')).toBeVisible();
    await field(page, 'Vị trí ứng tuyển').fill('Kỹ sư phần mềm');
    await field(page, 'Dự án tiêu biểu').fill('JobRadius');
    await field(page, 'Ngoại ngữ').fill('Anh B2');
    await page.getByRole('button', { name: 'Lưu thay đổi', exact: true }).click();
    await expect(page.getByText('Đã lưu thay đổi.')).toBeVisible();
    const output = await context.request.get('/api/v1/me/resume/download?format=txt');
    expect(await output.text()).toContain('JobRadius');
    await snap('manual');
    await page.getByRole('button', { name: /Dùng CV có sẵn/ }).click();
    await expect(page.getByLabel('Giới thiệu bản thân')).toBeHidden();
    await field(page, 'Tệp CV').setInputFiles({
      name: 'chosen.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf(1),
    });
    await page.getByRole('button', { name: 'Tải CV lên' }).click();
    await expect(page.locator('.cv-item')).toContainText('Đang sử dụng');
    await page.reload();
    await expect(page.locator('.resume-tools')).toContainText('chosen.pdf');
    await snap('file');
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    ).toBeTruthy();
    await page.getByRole('button', { name: 'Xem trước PDF' }).click();
    await expect(page.getByRole('dialog').locator('canvas').first()).toBeVisible();
    await page.keyboard.press('Escape');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Word', exact: true }).click();
    expect((await download).suggestedFilename()).toBe('JobRadius.docx');
    await page.getByRole('button', { name: /Tự tạo hồ sơ/ }).click();
    await page.getByRole('button', { name: 'Chuyên nghiệp' }).click();
    await page.getByRole('button', { name: 'Lưu và dùng hồ sơ này' }).click();
    await expect(page.getByText('Đã lưu thay đổi.')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Chuyên nghiệp' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(field(page, 'Tệp CV')).toBeHidden();
    await expect(field(page, 'Dự án tiêu biểu')).toHaveValue('JobRadius');
    await page.getByRole('button', { name: /Dùng CV có sẵn/ }).click();
    await field(page, 'Tệp CV').setInputFiles({
      name: 'new.pdf',
      mimeType: 'application/pdf',
      buffer: await readFile('docs/CV-mau-lam-vuon.pdf'),
    });
    await page.getByRole('button', { name: 'Tải CV lên', exact: true }).click();
    const details = page.locator('#cv-readback');
    await expect(details).toContainText('Thông tin cần đối chiếu');
    await expect(details).toContainText('Đã đọc 1/1 trang');
    await details.scrollIntoViewIfNeeded();
    await snap('compare');
    await expect(details.getByRole('button', { name: 'Nhập vào bản nháp hồ sơ' })).toHaveCount(0);
    await field(page, 'Tệp CV').setInputFiles({
      name: 'correct.pdf',
      mimeType: 'application/pdf',
      buffer: samplePdf(1, false, user),
    });
    await page.getByRole('button', { name: 'Tải CV lên', exact: true }).click();
    await details.getByRole('button', { name: 'Nhập vào bản nháp hồ sơ' }).click();
    await expect(field(page, 'Dự án tiêu biểu')).toHaveValue('');
    await expect(page.locator('.editable-skills .skill-name')).toHaveCount(0);
    expect((await (await context.request.get('/api/v1/me/profile')).json()).data.projects).toBe(
      'JobRadius',
    );
  } finally {
    await context.close();
  }
});
