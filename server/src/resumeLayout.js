import { isSectionLabel } from './parseResume.js';

// Use page coordinates rather than PDF stream order. OCR supplies word boxes
// in pixels, PDF.js supplies text runs in points. Thresholds scale with the page.
export function pageText(boxes, width) {
  const rows = [];
  for (const box of boxes.filter((b) => b.text.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) {
    let row = rows.at(-1);
    if (!row || box.y - row.y > Math.max(width * 0.004, box.size * 0.35)) {
      row = { y: box.y, words: [], cells: [] };
      rows.push(row);
    }
    row.words.push(box);
  }
  const starts = new Map();
  for (const row of rows) {
    for (const b of row.words.sort((a, b) => a.x - b.x)) {
      const prev = row.cells.at(-1);
      if (!prev || b.x - prev.end > width * 0.042) {
        row.cells.push({ ...b });
        if (prev) {
          const k = Math.round((b.x / width) * 50);
          if (k >= 10 && k <= 40) starts.set(k, (starts.get(k) || 0) + 1);
        }
      } else {
        prev.text += (b.x - prev.end > b.size * 0.13 ? ' ' : '') + b.text;
        prev.end = Math.max(prev.end, b.end);
      }
    }
  }
  const [pos, count] = [...starts].sort((a, b) => b[1] - a[1])[0] || [];
  const plain = (row) => row.cells.map((b) => b.text.trim()).join(' ');
  if (!pos || count < 3) return rows.map(plain).join('\n');
  const split = (width * (pos - 0.7)) / 50;
  const paired = rows.filter((r) => r.cells[0].x < split && r.cells.some((b) => b.x >= split));
  if (paired.length < 3) return rows.map(plain).join('\n');
  const table = paired.filter((r) => isSectionLabel(r.cells[0].text)).length >= paired.length * 0.6;
  if (table) return rows.flatMap((row) => row.cells.map((b) => b.text.trim())).join('\n');
  const header = [],
    left = [],
    right = [];
  for (const r of rows) {
    if (r.y < paired[0].y) header.push(plain(r));
    else {
      for (const [col, items] of [
        [left, r.cells.filter((b) => b.x < split)],
        [right, r.cells.filter((b) => b.x >= split)],
      ]) {
        if (items.length) col.push(plain({ cells: items }));
      }
    }
  }
  return [...header, ...left, '', ...right].join('\n');
}
