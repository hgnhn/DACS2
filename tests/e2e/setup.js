import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateFixture } from '../fixtures/generate.mjs';
const root = fileURLToPath(new URL('../../', import.meta.url));
export default async function setup() {
  const target = new URL(process.env.TEST_DATABASE_URL);
  if (!decodeURIComponent(target.pathname.slice(1)).endsWith('_test'))
    throw new Error('Refusing E2E setup outside a _test database.');
  // Run sequentially, on the same explicit test configuration passed to webServer.
  const environment = {
    ...process.env,
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    CV_DIRECTORY: path.join(root, 'server/storage/e2e-cvs'),
  };
  for (const script of ['server/scripts/migrate.js', 'server/scripts/seed.js']) {
    const result = spawnSync(process.execPath, [path.join(root, script)], {
      cwd: root,
      env: environment,
      stdio: 'inherit',
    });
    if (result.status !== 0) throw new Error(`E2E setup failed: ${script}`);
  }
  generateFixture();
}
