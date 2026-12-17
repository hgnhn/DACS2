import { verifyMobileUI, randomMobile } from './helpers.js';
import { test, expect } from '@playwright/test';
import { loginUI, account, mutate, verifyCompany } from './helpers.js';
test('Paid job invites an anonymous gardener who shares a generated CV', async ({
  browser,
}, info) => {
  const { viewport, isMobile, hasTouch } = info.project.use,
    options = { viewport, isMobile, hasTouch };
  const c = await account(browser, 'candidate', 'opportunity', options),
    e = await account(browser, 'employer', 'talent', options);
  try {
    const cr = c.context.request,
      er = e.context.request;
    const catalogs = (await (await cr.get('/api/v1/catalogs')).json()).data;
    const cityId = catalogs.cities.find((x) => x.code === 'DN').id;
    await mutate(cr, 'PATCH', '/me/profile', { skills: ['Làm vườn'], phone: randomMobile() });
    const listing = await mutate(cr, 'PUT', '/me/talent-listing', {
      status: 'active',
      recommendations: true,
      preferences: { cities: [cityId], types: ['full_time'], years: 2 },
    });
    await mutate(er, 'POST', '/employer/company', {
      name: 'Nhà vườn mẫu',
      contactEmail: e.email,
      description: 'Minh họa',
      website: '',
      phone: '0900000001',
    });
    await verifyCompany(browser, er);
    const vacancy = await mutate(er, 'POST', '/employer/jobs', {
      title: 'Tưới nước cho cây',
      description: 'Tưới cây',
      requirements: 'Chăm sóc cây cảnh',
      categoryId: catalogs.categories[0].id,
      cityId,
      workMode: 'onsite',
      lat: 16,
      lng: 108,
      address: 'Đà Nẵng',
      employmentType: 'full_time',
      deadline: '2099-12-31',
    });
    const order = await mutate(er, 'POST', '/payment-orders', {
      jobId: vacancy.id,
      plan: 'standard',
    });
    await mutate(er, 'POST', '/payment-orders/' + order.id + '/simulate', { paid: true });
    await e.page.goto('/employer/talents');
    const row = e.page.locator('.market-row').filter({ hasText: listing.id.slice(0, 8) });
    await row.locator('[name=jobId]').selectOption(vacancy.id);
    await row.getByRole('button', { name: 'Mời ứng tuyển' }).click();
    await expect(row.getByText('Đã lưu')).toBeVisible();
    await c.page.goto('/candidate/opportunities');
    const bell = c.page.getByRole('button', { name: 'Thông báo', exact: true });
    await bell.click();
    const panel = c.page.locator('#notification-panel');
    const item = panel.getByRole('link', { name: /Lời mời ứng tuyển mới/ });
    await expect(item).toContainText('Nhà vườn mẫu');
    await expect(item).toContainText('Tưới nước cho cây');
    expect(await panel.locator('.feed-item').count()).toBeLessThanOrEqual(5);
    const invitationUrl = await item.getAttribute('href');
    expect(invitationUrl).toMatch(/^\/candidate\/opportunities#invitation-/);
    await item.click();
    await expect(c.page).toHaveURL(invitationUrl);
    const destination = c.page.locator('article' + new URL(c.page.url()).hash);
    await expect(destination).toContainText('Tưới nước cho cây');
    await expect(destination).toBeFocused();
    await expect(destination).toBeInViewport();
    await expect(panel).toBeHidden();
    const accepted = c.page.waitForResponse(
      (r) => r.url().includes('/me/invitations/') && r.request().method() === 'PATCH',
    );
    await c.page.getByRole('button', { name: 'Đồng ý nộp CV' }).click();
    const dialog = c.page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Tiếp tục', exact: true }).click();
    await verifyMobileUI(dialog);
    for (const name of ['Xem lại', 'Gửi hồ sơ'])
      await c.page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
    const result = await accepted;
    expect(result.status()).toBe(201);
    const application = (await result.json()).data;
    const employerPath = '/employer/applications/' + application.id;
    await e.page.getByRole('button', { name: 'Thông báo', exact: true }).click();
    const received = e.page.getByRole('link', {
      name: /E2E candidate đã nhận lời mời và ứng tuyển/,
    });
    await expect(received).toContainText(vacancy.title);
    await expect(received).toHaveAttribute('href', employerPath);
    await received.click();
    await expect(e.page).toHaveURL(employerPath);
    await expect(e.page.getByText(c.email, { exact: true })).toBeVisible();
    expect((await er.get('/api/v1/employer/applications/' + application.id + '/cv')).status()).toBe(
      200,
    );
    for (const [expectedStatus, status] of [
      ['submitted', 'reviewing'],
      ['reviewing', 'accepted'],
    ])
      await mutate(er, 'PATCH', employerPath + '/status', { expectedStatus, status, note: '' });
    await bell.click();
    const checkFeed = async (scope) => {
      for (const [action, status] of [
        ['đã xem hồ sơ của bạn', 'Đã nộp'],
        ['đã tải CV của bạn', 'Đã nộp'],
        ['đã cập nhật đơn ứng tuyển', 'Đang xem xét'],
        ['đã cập nhật đơn ứng tuyển', 'Được chấp nhận'],
      ]) {
        const link = scope
          .getByRole('link')
          .filter({ hasText: action })
          .filter({ hasText: status });
        await expect(link.locator('strong')).toHaveText('Nhà vườn mẫu');
        await expect(link.locator('.feed-job')).toHaveText(vacancy.title);
        await expect(link.locator('.badge')).toHaveText(status);
        await expect(link).toHaveAttribute('href', '/candidate/applications/' + application.id);
      }
    };
    await checkFeed(panel);
    await panel.getByRole('link', { name: /Được chấp nhận/ }).click();
    await expect(c.page).toHaveURL('/candidate/applications/' + application.id);
    const timeline = c.page.locator('.timeline');
    await expect(timeline).toContainText('Đã xem đơn');
    await expect(timeline).toContainText('Đã tải CV');
    await c.page.getByRole('button', { name: 'Xác nhận nhận việc' }).click();
    await c.page.getByRole('dialog').getByRole('button', { name: 'Xác nhận', exact: true }).click();
    await expect(timeline).toContainText('Đã nhận việc');
    await c.page.goto('/notifications');
    await checkFeed(c.page.locator('.feed-all'));
  } finally {
    await c.context.close();
    await e.context.close();
  }
});
test('Frontend talent search explains matching public skills on anonymous profiles', async ({
  page,
  browser,
}) => {
  const c = await account(browser, 'candidate', 'public-skills');
  const cr = c.context.request;
  try {
    const catalog = (await (await cr.get('/api/v1/catalogs')).json()).data;
    const city = catalog.cities.find((x) => x.code === 'DN');
    await mutate(cr, 'PATCH', '/me/profile', {
      skills: ['HTML', 'CSS', 'React', 'SQL'],
      phone: randomMobile(),
    });
    const listing = await mutate(cr, 'PUT', '/me/talent-listing', {
      status: 'active',
      preferences: { cities: [city.id], types: ['full_time'], years: 2 },
    });
    await loginUI(page, 'employer@demo.local');
    await page.goto('/employer/talents');
    const input = page.getByLabel('Kỹ năng hoặc vị trí');
    await input.fill('Frontend');
    await page.getByRole('button', { name: 'Lọc ứng viên' }).click();
    const card = page.locator('#match-' + listing.id);
    await expect(card.locator('.job-related-term')).toHaveText(
      'Liên quan đến “Frontend” qua HTML, CSS, React',
    );
    await expect(card).toContainText('SQL');
    await expect(card).not.toContainText(c.email);
    await input.fill('HTML');
    await input.press('Enter');
    await expect(card).toContainText('HTML · CSS · React · SQL');
    await expect(card.locator('.job-related-term')).toHaveCount(0);
    await mutate(cr, 'PATCH', '/me/talent-listing/status', { status: 'paused' });
  } finally {
    await c.context.close();
  }
});
test('JobRadius marketplace layouts and privacy', async ({ page }, info) => {
  await page.route('https://tile.openstreetmap.org/**', (r) => r.abort());
  for (const [email, route, title] of [
    ['candidate5', '/candidate/opportunities', 'Hồ sơ chờ việc'],
    ['employer', '/employer/talents', 'Tìm ứng viên'],
    ['danang', '/admin/operations', 'Điều hành theo địa bàn'],
    ['central', '/admin/operations', 'Điều hành theo địa bàn'],
  ]) {
    await loginUI(page, email + '@demo.local');
    await page.goto(route);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.locator('.loading-state')).toHaveCount(0);
    if (email === 'central') {
      const panel = page.locator('details').filter({ hasText: 'Địa bàn có quản trị viên tại chỗ' });
      await panel.locator('summary').click();
      await expect(panel).toContainText('Miền Trung');
      await expect(panel).not.toContainText('Miền Bắc');
      await expect(panel).toContainText('Quảng Trị');
    }
    if (email === 'candidate5')
      await expect(page.locator('[name=cityId] option:checked')).toHaveText('Đà Nẵng');
    if (email === 'employer') {
      await expect(
        page.locator('.market-row').filter({ hasText: 'Làm vườn' }).first(),
      ).toBeVisible();
      await expect(page.locator('.market')).not.toContainText('candidate5@demo.local');
    }
    await page.screenshot({
      path: '.local/market-' + info.project.name + '-' + email + '.png',
      fullPage: true,
    });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBeTruthy();
    await page.context().clearCookies();
  }
});
