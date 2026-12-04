import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool, transaction } from '../src/db.js';
export async function migrate(database = pool) {
  const directory = fileURLToPath(new URL('../migrations/', import.meta.url));
  await transaction(database, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(72199421)');
    await client.query(
      'CREATE TABLE IF NOT EXISTS schema_migrations(version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    for (const file of (await readdir(directory)).filter((f) => f.endsWith('.sql')).sort()) {
      if ((await client.query('SELECT 1 FROM schema_migrations WHERE version=$1', [file])).rowCount)
        continue;
      await client.query(await readFile(`${directory}/${file}`, 'utf8'));
      await client.query('INSERT INTO schema_migrations(version) VALUES($1)', [file]);
      console.log(`Applied ${file}`);
    }
  });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await migrate();
  } finally {
    await pool.end();
  }
}
