import { fork } from 'node:child_process';
import { createApp } from './app.js';
import { config } from './config.js';
import { pool } from './db.js';
await pool.query('SELECT 1');
const worker = fork(new URL('./worker.js', import.meta.url), [], { windowsHide: true });
worker.on('exit', () => console.log('Background worker stopped'));
const app = createApp();
const server = app.listen(config.port, '127.0.0.1', () =>
  console.log(`Recruitment API: http://localhost:${config.port}`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    worker.kill();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  });
