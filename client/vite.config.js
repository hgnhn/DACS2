import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const pdfRoot = path.dirname(require.resolve('pdfjs-dist/package.json'));
const pdfAssets = () => ({
  name: 'local-pdf-fonts',
  generateBundle() {
    for (const group of ['standard_fonts', 'cmaps'])
      for (const file of readdirSync(path.join(pdfRoot, group))) {
        this.emitFile({
          type: 'asset',
          fileName: `pdf-assets/${group}/${file}`,
          source: readFileSync(path.join(pdfRoot, group, file)),
        });
      }
  },
  configureServer(server) {
    server.middlewares.use('/pdf-assets/', (req, res, next) => {
      const parts = (req.url || '').split('/');
      if (
        parts.length !== 2 ||
        !['standard_fonts', 'cmaps'].includes(parts[0]) ||
        !/^[a-zA-Z0-9_.-]+$/.test(parts[1])
      )
        return next();
      try {
        res.end(readFileSync(path.join(pdfRoot, ...parts)));
      } catch {
        next();
      }
    });
  },
});
export default defineConfig({
  plugins: [react(), pdfAssets()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:3000' } },
  build: { chunkSizeWarningLimit: 700 },
});
