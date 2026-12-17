import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    env: {
      SMS_GATEWAY_URL: '',
      SMS_GATEWAY_TOKEN: '',
      SMTP_URL: '',
      MAIL_FROM: '',
      TURNSTILE_SITE_KEY: '',
      TURNSTILE_SECRET: '',
      JOBRADIUS_MODE: 'demo',
      APP_ORIGIN: 'http://localhost:3000',
    },
    pool: 'threads',
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
  },
});
