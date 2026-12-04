import { test, expect } from '@playwright/test';
import { language } from './helpers.js';

test('response tìm kiếm cũ không ghi đè danh sách hoặc bản đồ mới khi hủy mạng không hiệu lực', async ({
  page,
  context,
}) => {
  await context.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  const source = await page.request.get('/api/v1/jobs?pageSize=1');
  expect(source.ok()).toBeTruthy();
  const seed = (await source.json()).data[0];
  expect(seed).toBeTruthy();
  // Simulate a transport that cannot cancel: the hook must also ignore late responses.
  await context.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = (input, options = {}) => {
      if (String(input).startsWith('/api/v1/jobs')) {
        const { signal, ...uncancelled } = options;
        return originalFetch(input, uncancelled);
      }
      return originalFetch(input, options);
    };
  });
  let releaseOld;
  const gate = new Promise((resolve) => {
    releaseOld = resolve;
  });
  const completed = [];
  let oldRequests = 0;
  await page.route(/\/api\/v1\/jobs(?:\/map)?\?/, async (route) => {
    const url = new URL(route.request().url());
    const query = url.searchParams.get('q');
    if (!['late-old', 'latest-new'].includes(query)) return route.continue();
    const old = query === 'late-old';
    const map = url.pathname.endsWith('/map');
    if (old) {
      oldRequests++;
      await gate;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        data: [
          {
            ...seed,
            title: old ? 'OLD RESPONSE MUST STAY HIDDEN' : 'LATEST SEARCH RESULT',
            lat: 21.0285,
            lng: 105.8542,
          },
        ],
        meta: map
          ? { totalMappable: 1, truncated: false, limit: 200 }
          : { total: 1, page: 1, pageSize: 20, totalPages: 1 },
      }),
    });
    completed.push(`${query}:${map ? 'map' : 'list'}`);
  });
  await page.goto('/jobs');
  await page.getByRole('textbox', { name: 'Từ khóa', exact: true }).fill('late-old');
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await expect.poll(() => oldRequests).toBe(2);
  await page.getByRole('textbox', { name: 'Từ khóa', exact: true }).fill('latest-new');
  await page.getByRole('button', { name: 'Tìm kiếm', exact: true }).click();
  await expect(page.getByRole('link', { name: 'LATEST SEARCH RESULT', exact: true })).toBeVisible();
  releaseOld();
  await expect.poll(() => completed.filter((item) => item.startsWith('late-old')).length).toBe(2);
  await language(page, 'en'); // Force another UI render after both late responses have arrived.
  await expect(page).toHaveURL(/q=latest-new/);
  await expect(page.getByRole('textbox', { name: 'Keyword', exact: true })).toHaveValue(
    'latest-new',
  );
  await expect(page.getByRole('link', { name: 'LATEST SEARCH RESULT', exact: true })).toBeVisible();
  await expect(page.getByText('OLD RESPONSE MUST STAY HIDDEN', { exact: true })).toHaveCount(0);
  const mobileToggle = (await page.getByRole('button', { name: 'Map', exact: true }).count()) > 0;
  if (mobileToggle) {
    await page.getByRole('button', { name: 'Map', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('button', { name: 'List', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  }
  await expect(page.locator('.leaflet-marker-icon')).toHaveAttribute(
    'aria-label',
    /^Job: LATEST SEARCH RESULT at /,
  );
  await page.locator('.leaflet-marker-icon').click();
  await expect(
    page.locator('.map-popup').getByRole('link', { name: 'LATEST SEARCH RESULT', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('OLD RESPONSE MUST STAY HIDDEN', { exact: true })).toHaveCount(0);
  await language(page, 'vi');
  await expect(page.locator('.leaflet-marker-icon')).toHaveAttribute(
    'aria-label',
    /^Việc làm: LATEST SEARCH RESULT tại /,
  );
  await expect(page.getByRole('button', { name: 'Phóng to', exact: true })).toBeVisible();
});
