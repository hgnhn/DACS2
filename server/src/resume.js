import { Document, ImageRun, Packer, Paragraph, TextRun } from 'docx';
import { Worker } from 'node:worker_threads';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { z } from 'zod';
import { fail, parse } from './domain.js';

export const templates = z.enum(['basic', 'professional', 'student']);
const accents = { basic: '087E79', professional: '233C62', student: '844530' };
export async function imageBytes(input, mode = 'document') {
  try {
    const pipeline = sharp(input, { limitInputPixels: 20000000, failOn: 'error' })
      .rotate()
      .flatten({ background: 'white' });
    const { format, pages } = await pipeline.metadata();
    if (pages > 1) throw Error();
    if (!['jpeg', 'png'].includes(format)) throw Error();
    if (mode === 'cover') pipeline.resize(1440, 360, { fit: 'cover', position: 'centre' });
    else if (mode === 'logo') pipeline.resize(420, 420, { fit: 'contain', background: 'white' });
    else if (mode === 'portrait') pipeline.resize(420, 420, { fit: 'cover', position: 'centre' });
    else pipeline.resize(1754, 2480, { fit: 'inside', withoutEnlargement: true });
    return await pipeline.jpeg({ quality: 90 }).toBuffer();
  } catch {
    fail(422, 'INVALID_IMAGE', 'Choose a valid JPG or PNG up to 20 megapixels');
  }
}
async function pdfBuffer(paint) {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  paint(doc);
  doc.end();
  return done;
}
export async function imagePdf(input) {
  const photo = await imageBytes(input);
  return pdfBuffer((doc) =>
    doc.image(photo, 0, 0, {
      fit: [doc.page.width, doc.page.height],
      align: 'center',
      valign: 'center',
    }),
  );
}
let running = 0;
export async function extract(bytes) {
  if (running >= 2) fail(429, 'RATE_LIMITED', 'Reader busy');
  running++;
  try {
    const result = await new Promise((resolve) => {
      const worker = new Worker(new URL('./extract.js', import.meta.url), {
        workerData: bytes,
        resourceLimits: { maxOldGenerationSizeMb: 160 },
      });
      const timer = setTimeout(() => finish(null), 45000);
      function finish(data) {
        clearTimeout(timer);
        resolve(data);
        worker.terminate();
      }
      worker.once('message', finish);
      worker.once('error', () => finish(null));
    });
    if (!result) fail(422, 'NO_TEXT', 'PDF locked, scanned or unreadable');
    return result;
  } finally {
    running--;
  }
}
export function fromProfile(p, user, template) {
  const sections = {
    bio: ['Giới thiệu', p.bio],
    objective: ['Mục tiêu nghề nghiệp', p.objective],
    activities: ['Hoạt động và tình nguyện', p.activities],
    skills: ['Kỹ năng', p.skills.join(', ')],
    experience: ['Kinh nghiệm', p.experience],
    education: ['Học vấn', p.education],
    projects: ['Dự án', p.projects],
    languages: ['Ngoại ngữ', p.languages],
    credentials: ['Chứng chỉ', p.credentials],
    achievements: ['Thành tích', p.achievements],
  };
  for (const row of p.history || []) {
    const extra = [row.title, row.organization, row.period, row.description]
      .filter(Boolean)
      .join(' · ');
    sections[row.kind][1] = [sections[row.kind][1], extra].filter(Boolean).join('\n');
  }
  const layouts = {
    basic: ['skills', 'bio', 'objective', 'experience', 'education'],
    professional: ['bio', 'objective', 'experience', 'skills', 'education'],
    student: ['education', 'skills', 'bio', 'objective', 'experience'],
  };
  return {
    title: user.name,
    contact: [
      p.headline && 'Vị trí ứng tuyển: ' + p.headline,
      [user.email, p.phone].filter(Boolean).join('  |  '),
      p.location && 'Nơi ở: ' + p.location,
      p.portfolio && 'Portfolio: ' + p.portfolio,
    ]
      .filter(Boolean)
      .join('\n'),
    template,
    portrait: p.portrait,
    sections: [
      ...layouts[template],
      'projects',
      'activities',
      'languages',
      'credentials',
      'achievements',
    ]
      .map((k) => sections[k])
      .filter(([, v]) => v),
  };
}
export function renderPdf({ title, contact, template, portrait, sections }) {
  return pdfBuffer((doc) => {
    const font =
      process.env.CV_FONT ||
      (process.platform === 'win32'
        ? 'C:/Windows/Fonts/arial.ttf'
        : '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf');
    const accent = '#' + accents[template];
    const left = 48,
      width = doc.page.width - 96;
    if (template === 'professional') doc.rect(0, 0, doc.page.width, 12).fill(accent);
    if (template === 'student') doc.rect(28, 48, 4, portrait ? 80 : 55).fill(accent);
    if (portrait) doc.image(portrait, left + width - 78, 48, { width: 78, height: 78 });
    const options = { width: width - (portrait ? 94 : 0) };
    doc.font(font).fillColor(accent).fontSize(23).text(title, left, 48, options).moveDown(0.25);
    if (contact) doc.fillColor('#334947').fontSize(11).text(contact, options);
    if (portrait) doc.y = Math.max(doc.y, 128);
    doc.moveDown(0.75);
    for (const [label, value] of sections) {
      if (doc.y > doc.page.height - 115) doc.addPage();
      if (label) doc.fillColor(accent).fontSize(15).text(label, { width }).moveDown(0.28);
      doc.fillColor('#193b3a').fontSize(11).text(value, { lineGap: 3, width }).moveDown(1);
    }
  });
}
async function word({ title, contact, template, portrait, sections }) {
  const children = [];
  if (portrait)
    children.push(
      new Paragraph({
        children: [
          new ImageRun({ type: 'jpg', data: portrait, transformation: { width: 90, height: 90 } }),
        ],
      }),
    );
  function line(text, size = 22, heading = false) {
    for (const value of text.split('\n'))
      children.push(
        new Paragraph({
          spacing: { before: heading ? 180 : 0, after: 80 },
          children: [
            new TextRun({
              text: value.replace(/[\u0000-\u0008\u000b-\u001f]/g, ''),
              font: 'Arial',
              size,
              bold: heading,
              color: heading ? accents[template] : '193B3A',
            }),
          ],
        }),
      );
  }
  line(title, 40, true);
  if (contact) line(contact);
  for (const [label, value] of sections) {
    if (label) line(label, 28, true);
    line(value);
  }
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}
const inFlightReads = new Map();
const recentReads = new Map();
export async function readOwned(db, dir, user, id) {
  const cv = (
    await db.query('SELECT stored_name,content FROM cvs WHERE id=$1 AND user_id=$2', [id, user.id])
  ).rows[0];
  if (!cv || !/^[a-f0-9-]{36}\.pdf$/i.test(cv.stored_name))
    fail(404, 'NOT_FOUND', 'CV unavailable');
  // Check ownership before reusing an immutable document for review and submission.
  const key = user.id + '/' + cv.stored_name;
  const recent = recentReads.get(key);
  if (recent && recent.until > Date.now()) return recent.data;
  if (inFlightReads.has(key)) return inFlightReads.get(key);
  const task = (async () => {
    const bytes =
      cv.content ||
      (await readFile(path.join(dir, cv.stored_name)).catch(() =>
        fail(404, 'FILE_UNAVAILABLE', 'CV unavailable'),
      ));
    return extract(bytes);
  })();
  inFlightReads.set(key, task);
  try {
    const data = await task;
    if (recentReads.size >= 32) recentReads.delete(recentReads.keys().next().value);
    const until = Date.now() + 120000;
    recentReads.set(key, { data, until });
    setTimeout(() => {
      if (recentReads.get(key)?.until === until) recentReads.delete(key);
    }, 120000).unref();
    return data;
  } finally {
    inFlightReads.delete(key);
  }
}
export async function exportDocument(req, res, pool, dir) {
  const { format, cvId, template, photo } = parse(
    z.object({
      format: z.enum(['pdf', 'txt', 'docx']),
      cvId: z.uuid().optional(),
      template: templates.optional(),
      photo: z.enum(['0', '1']).default('1'),
    }),
    req.query,
  );
  const p = (await pool.query('SELECT * FROM candidate_profiles WHERE user_id=$1', [req.user.id]))
    .rows[0];
  if (!p) fail(404, 'NOT_FOUND', 'No profile');
  if (photo === '0') p.portrait = null;
  let source;
  if (cvId) {
    const { text, truncated } = await readOwned(pool, dir, req.user, cvId);
    if (truncated) fail(422, 'PDF_TOO_LONG', 'Use the original PDF to avoid truncation');
    const [first, ...rest] = text
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
    source = {
      title: first,
      contact: '',
      sections: [['', rest.join('\n')]],
      portrait: p.portrait,
      template: template || 'basic',
    };
  } else {
    if (!p.phone.trim() || !p.skills.length)
      fail(422, 'PROFILE_INCOMPLETE', 'Add skills and phone');
    source = fromProfile(p, req.user, template || p.resume_template);
  }
  const content =
    format === 'pdf'
      ? await renderPdf(source)
      : format === 'docx'
        ? await word(source)
        : Buffer.from(
            '\uFEFF' +
              [source.title, source.contact, ...source.sections.flat()]
                .filter(Boolean)
                .join('\r\n'),
          );
  res.attachment('JobRadius.' + format).send(content);
}
