import { readdir } from 'node:fs/promises';
import { pool } from '../src/db.js';
import { config } from '../src/config.js';
try {
  const records = (await pool.query('SELECT stored_name FROM cvs WHERE NOT generated')).rows.map((c) => c.stored_name);
  const files = await readdir(config.cvDirectory).catch((e) =>
    e.code === 'ENOENT' ? [] : Promise.reject(e),
  );
  const recordSet = new Set(records),
    fileSet = new Set(files);
  const report = {
    directory: config.cvDirectory,
    orphanFiles: files.filter((f) => !recordSet.has(f)),
    missingFiles: records.filter((f) => !fileSet.has(f)),
    databaseFiles: records.length,
    diskFiles: files.length,
  };
  console.log(JSON.stringify(report, null, 2));
  console.log(
    'Read-only audit. Stop the server, back up database and CV directory, review files manually, then deliberately remove confirmed orphans. Never remove referenced or archived CVs.',
  );
} finally {
  await pool.end();
}
