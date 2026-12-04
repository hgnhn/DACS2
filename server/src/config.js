import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../', import.meta.url));
dotenv.config({ path: path.join(root, '.env'), quiet: true });
if (!process.env.DATABASE_URL)
  throw new Error('DATABASE_URL is required. Run the documented local database setup first.');
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32)
  throw new Error('SESSION_SECRET must be explicitly configured with at least 32 characters.');
export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL,
  sessionSecret: process.env.SESSION_SECRET,
  production: process.env.NODE_ENV === 'production',
  secureCookie: process.env.COOKIE_SECURE === 'true',
  origin: process.env.APP_ORIGIN || `http://localhost:${process.env.PORT || 3000}`,
  cvDirectory: path.resolve(root, process.env.CV_DIRECTORY || 'server/storage/cvs'),
  clientDirectory: path.join(root, 'client/dist'),
};
