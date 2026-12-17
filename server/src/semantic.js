import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
let extractor;
const cache = new Map();
export const model = 'Xenova/multilingual-e5-small';
export async function loadEncoder(download = false) {
  const { env, pipeline } = await import('@huggingface/transformers');
  env.allowRemoteModels = download;
  const cache_dir = fileURLToPath(new URL('../../.local/models/', import.meta.url));
  extractor = await pipeline('feature-extraction', model, {
    cache_dir,
    dtype: 'q8',
    device: 'cpu',
    // Keep the API and CV/OCR workers responsive during a cold market scan.
    session_options: { intraOpNumThreads: 2, interOpNumThreads: 1 },
  });
}
export async function encode(db, value) {
  if (!extractor || !value) return null;
  const text = 'query: ' + value.replace(/\S+@\S+|\d[\d +.-]{7,}/g, '').slice(0, 800);
  const hash = createHash('sha256')
    .update(model + text)
    .digest('hex');
  if (cache.has(hash)) return cache.get(hash);
  if (cache.size >= 8192) cache.delete(cache.keys().next().value);
  const row =
    db && (await db.query('SELECT vector FROM skill_embeddings WHERE hash=$1', [hash])).rows[0];
  if (row) {
    cache.set(hash, row.vector);
    return row.vector;
  }
  const vector = Array.from((await extractor(text, { pooling: 'mean', normalize: true })).data);
  cache.set(hash, vector);
  if (db)
    await db.query(
      'INSERT INTO skill_embeddings(hash,vector) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [hash, vector],
    );
  return vector;
}
