import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const settings = {};
try {
  for (const line of readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (match) settings[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {
  /* environment variables may supply configuration */
}
const testUrl = process.env.TEST_DATABASE_URL || settings.TEST_DATABASE_URL;
if (!testUrl) throw new Error('E2E requires TEST_DATABASE_URL in .env or environment.');
const dbName = decodeURIComponent(new URL(testUrl).pathname.slice(1));
if (!dbName.endsWith('_test'))
  throw new Error('E2E refuses a database whose name does not end with _test.');
if (testUrl === (process.env.DATABASE_URL || settings.DATABASE_URL))
  throw new Error('E2E and application DATABASE_URL must differ.');
const environment = {
  DATABASE_URL: testUrl,
  TEST_DATABASE_URL: testUrl,
  JOBRADIUS_TEST: 'true',
  SMS_GATEWAY_URL: '',
  SMS_GATEWAY_TOKEN: '',
  SMTP_URL: '',
  MAIL_FROM: '',
  TURNSTILE_SITE_KEY: '',
  TURNSTILE_SECRET: '',
  JOBRADIUS_MODE: 'demo',
  CV_DIRECTORY: path.join(root, 'server/storage/e2e-cvs'),
  NODE_ENV: 'production',
  PORT: '3000',
  HOST: '127.0.0.1',
  APP_ORIGIN: 'http://localhost:3000',
};
process.env.TEST_DATABASE_URL = testUrl;
export default defineConfig({
  testDir: './tests/e2e',
  globalSetup: './tests/e2e/setup.js',
  fullyParallel: false,
  workers: 1,
  timeout: 60000,
  expect: { timeout: 10000 },
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  outputDir: 'test-results',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 1000 } },
    },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: 'npm start',
    url: 'http://localhost:3000',
    reuseExistingServer: process.env.E2E_REUSE_SERVER === 'true',
    timeout: 120000,
    env: environment,
  },
});
