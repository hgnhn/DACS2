import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';

// Run the actual start entry with a development env; it must serve client/dist.
const root = fileURLToPath(new URL('../../', import.meta.url));
const port = 3002;
let childError;
const child = spawn(process.execPath, [path.join(root, 'server/src/start.js')], {
  cwd: root,
  env: {
    ...process.env,
    NODE_ENV: 'development',
    PORT: String(port),
    APP_ORIGIN: `http://localhost:${port}`,
  },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'pipe'],
});
child.stdout.resume();
child.stderr.resume();
child.on('error', (error) => {
  childError = error;
});
try {
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (childError || child.exitCode !== null)
      throw new Error('Production smoke-test server could not start');
    try {
      const response = await fetch(`http://127.0.0.1:${port}/`);
      if (response.status === 200) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert(ready, 'Built frontend must return HTTP 200');
  const frontend = await fetch(`http://127.0.0.1:${port}/jobs`);
  assert.equal(frontend.status, 200);
  assert.match(frontend.headers.get('content-type'), /text\/html/);
  assert.match(await frontend.text(), /<div id="root"><\/div>/);
  const api = await fetch(`http://127.0.0.1:${port}/api/v1/catalogs`);
  assert.equal(api.status, 200);
  assert(Array.isArray((await api.json()).data.cities));
  console.log(
    'Production start smoke passed on port 3002: frontend 200, SPA route 200, API 200 with NODE_ENV=development input.',
  );
} finally {
  if (child.exitCode === null) child.kill('SIGTERM');
}
