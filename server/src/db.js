import pg from 'pg';
import { config } from './config.js';
export const pool = new pg.Pool({ connectionString: config.databaseUrl, max: 10 });
pool.on('error', () => console.error('Database connection unavailable'));
export async function transaction(pool, operation) {
  // Bài 7 · BEGIN và mọi câu SQL trong operation phải chạy trên cùng kết nối để có thể hoàn tác cả nhóm.
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await operation(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
