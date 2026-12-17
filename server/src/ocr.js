import { pageText } from './resumeLayout.js';
import { mkdtemp, copyFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createWorker } from 'tesseract.js';
import vie from '@tesseract.js-data/vie';
import eng from '@tesseract.js-data/eng';

// Bound both the rendered pixel count and work per scan. All language data stays local.
export async function readScan(pdf, indices) {
  const langPath = await mkdtemp(path.join(tmpdir(), 'jobradius-ocr-'));
  let worker;
  try {
    for (const { code, langPath: source } of [vie, eng]) {
      const name = code + '.traineddata.gz';
      await copyFile(path.join(source, name), path.join(langPath, name));
    }
    worker = await createWorker('vie+eng', 1, {
      langPath,
      cacheMethod: 'none',
      errorHandler: () => {},
    });
    const pages = new Map();
    for (const i of indices) {
      const page = await pdf.getPage(i);
      const { width, height } = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2.5, 2000 / Math.max(width, height)) });
      const frame = pdf.canvasFactory.create(Math.ceil(viewport.width), Math.ceil(viewport.height));
      try {
        await page.render({ canvasContext: frame.context, viewport }).promise;
        const { data } = await worker.recognize(
          frame.canvas.toBuffer('image/png'),
          {},
          { text: true, blocks: true },
        );
        if (data.confidence >= 30) {
          const boxes = (data.blocks || []).flatMap((block) =>
            block.paragraphs.flatMap((p) =>
              p.lines.flatMap((line) =>
                line.words.map(({ text, bbox: b }) => ({
                  text,
                  x: b.x0,
                  y: (b.y0 + b.y1) / 2,
                  end: b.x1,
                  size: b.y1 - b.y0,
                })),
              ),
            ),
          );
          pages.set(i, pageText(boxes, viewport.width).trim() || data.text.trim());
        }
      } finally {
        pdf.canvasFactory.destroy(frame);
      }
    }
    return pages;
  } finally {
    await worker?.terminate();
    await rm(langPath, { recursive: true, force: true });
  }
}
