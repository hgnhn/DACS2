import { fromBufferPromise } from 'yauzl';
import { SaxesParser } from 'saxes';
import { fail } from './domain.js';
import { renderPdf } from './resume.js';

export const wordMime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

// Read only the document body. Never follow relationships, run macros or unpack to disk.
export async function docxToPdf(buffer) {
  let archive, lines;
  try {
    archive = await fromBufferPromise(buffer, { lazyEntries: true });
    if (archive.entryCount > 1000) throw Error();
    let document;
    for await (const entry of archive.eachEntry()) {
      if (entry.fileName !== 'word/document.xml') continue;
      if (document || entry.isEncrypted() || entry.uncompressedSize > 2_000_000) throw Error();
      const chunks = [];
      const stream = await archive.openReadStreamPromise(entry);
      let size = 0;
      for await (const chunk of stream) {
        size += chunk.length;
        if (size > 2_000_000) throw Error();
        chunks.push(chunk);
      }
      document = Buffer.concat(chunks).toString('utf8');
    }
    if (!document) throw Error();
    const parser = new SaxesParser({ xmlns: true });
    let line = '',
      inside = false;
    lines = [];
    parser.on('doctype', () => {
      throw Error();
    });
    parser.on('opentag', (tag) => {
      if (tag.local === 't') inside = true;
      if (['tab', 'br'].includes(tag.local)) line += ' ';
    });
    parser.on('text', (text) => {
      if (inside) line += text;
    });
    parser.on('closetag', (tag) => {
      if (tag.local === 't') inside = false;
      if (tag.local === 'p') {
        if (line.trim()) lines.push(line.trim());
        line = '';
      }
    });
    parser.write(document).close();
    if (!lines.length || lines.length > 2000 || lines.join('\n').length > 60000) throw Error();
  } catch {
    fail(422, 'INVALID_DOCX', 'Unable to read this Word document');
  } finally {
    archive?.close();
  }
  const title = lines[0].length <= 100 ? lines.shift() : 'CV';
  return renderPdf({ title, template: 'basic', sections: [['', lines.join('\n')]] });
}
