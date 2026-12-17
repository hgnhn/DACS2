import { pageText } from './resumeLayout.js';
import { parseResume } from './parseResume.js';
import { workerData, parentPort } from 'node:worker_threads';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
try {
  const pdf = await getDocument({
    data: new Uint8Array(workerData),
    isEvalSupported: false,
    useSystemFonts: false,
    verbosity: 0,
  }).promise;
  const pages = [],
    scan = [];
  const limit = Math.min(pdf.numPages, 12);
  for (let i = 1; i <= limit; i++) {
    const page = await pdf.getPage(i);
    const { items } = await page.getTextContent();
    const viewport = page.getViewport({ scale: 1 });
    const boxes = items
      .filter((item) => item.str?.trim())
      .map((item) => {
        const [x, y] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
        return { text: item.str, x, y, end: x + item.width, size: item.height };
      });
    const content = pageText(boxes, viewport.width);
    pages.push(content);
    if (content.length < 10) scan.push(i);
  }
  // A text cover page must not suppress OCR on later scanned pages.
  const ocrPages = scan.slice(0, 3);
  if (ocrPages.length) {
    const { readScan } = await import('./ocr.js');
    const recognized = await readScan(pdf, ocrPages);
    for (const [i, value] of recognized) if (value) pages[i - 1] = value;
  }
  const unreadPages = scan.filter((i) => pages[i - 1].length < 10);
  const raw = pages.join('\n').normalize('NFC');
  const text = raw.slice(0, 60000);
  if (text.trim().length < 10) throw Error();
  parentPort.postMessage({
    ...parseResume(text),
    text,
    preview: text.slice(0, 2000),
    scanned: !!ocrPages.length,
    pageCount: pdf.numPages,
    pagesRead: limit - unreadPages.length,
    unreadPages,
    ocrPages,
    truncated:
      pdf.numPages > limit || scan.length > 3 || raw.length > 60000 || unreadPages.length > 0,
  });
} catch {
  parentPort.postMessage(null);
}
