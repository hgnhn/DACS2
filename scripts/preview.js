// Keep a preview separate from the test server, on the demo database.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
process.env.PORT = process.env.PREVIEW_PORT || '3001';
process.env.APP_ORIGIN = `http://localhost:${process.env.PORT}`;
process.env.NODE_ENV = 'production';
writeFileSync(
  fileURLToPath(new URL('../.local/preview.pid', import.meta.url)),
  String(process.pid),
);
await import('../server/src/index.js');
