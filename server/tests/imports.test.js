import PDFDocument from 'pdfkit';
import { parseResume } from '../src/parseResume.js';
import { contactDifferences } from '../../shared/resume.js';
import { it, expect } from 'vitest';
import { Document, Paragraph, Packer } from 'docx';
import sharp from 'sharp';
import { docxToPdf } from '../src/docxImport.js';
import { extract, imagePdf } from '../src/resume.js';

it('distinguishes account contacts, references and incomplete section imports', () => {
  const { fields, overflow } = parseResume(
    'Nguyễn An\nan@demo.local\n+84 901 234 567\nProjects: Garden\nChứng chỉ: Excel\nLanguages: ' +
      'a'.repeat(550) +
      '\nReferences\nfriend@test.local',
  );
  expect(fields).toMatchObject({
    projects: 'Garden',
    credentials: 'Excel',
    email: 'an@demo.local',
  });
  expect(overflow).toEqual(['languages']);
  expect(
    contactDifferences(fields, { name: 'Nguyen An', email: 'AN@demo.local' }, '0901234567'),
  ).toEqual([]);
  expect(
    contactDifferences(fields, { name: 'Other', email: 'other@test.local' }, '0901111111'),
  ).toEqual(['name', 'email', 'phone']);
  expect(parseResume('References\nSomeone Else\n0987654321').fields).not.toHaveProperty('phone');
});
it('converts Vietnamese DOCX to a readable PDF and rejects a bogus Word file', async () => {
  const doc = await Packer.toBuffer(
    new Document({
      sections: [
        {
          children: ['Nguyễn Minh Anh', 'Kỹ năng: Excel, SQL', '0901234567'].map(
            (text) => new Paragraph(text),
          ),
        },
      ],
    }),
  );
  const pdf = await docxToPdf(doc);
  expect(pdf.subarray(0, 4).toString()).toBe('%PDF');
  expect((await extract(pdf)).fields).toMatchObject({
    name: 'Nguyễn Minh Anh',
    phone: '0901234567',
    skills: ['Excel', 'SQL'],
  });
  await expect(docxToPdf(Buffer.from('Invalid Word data'))).rejects.toMatchObject({
    code: 'INVALID_DOCX',
  });
});
it('recognizes the text of a CV saved as an image offline', async () => {
  const png = await sharp(
    Buffer.from(
      '<svg width="900" height="620" xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="white"/><g font-family="Arial" font-size="45" fill="black"><text x="60" y="120">Nguyen Minh Anh</text><text x="60" y="220">Skills: Excel, SQL</text><text x="60" y="320">Phone: 0901234567</text></g></svg>',
    ),
  )
    .png()
    .toBuffer();
  const data = await extract(await imagePdf(png));
  expect(data.scanned).toBe(true);
  expect(data.text).toContain('Excel');
  const mixed = new PDFDocument();
  const chunks = [];
  const done = new Promise((resolve) => mixed.on('end', () => resolve(Buffer.concat(chunks))));
  mixed.on('data', (chunk) => chunks.push(chunk));
  mixed.text('Education: Economics').addPage().image(png, 30, 30, { width: 480 });
  mixed.end();
  const parsed = await extract(await done);
  expect(parsed).toMatchObject({ pageCount: 2, pagesRead: 2, ocrPages: [2], truncated: false });
  expect(parsed.text).toContain('Economics');
  expect(parsed.text).toContain('Excel');
}, 55000);
