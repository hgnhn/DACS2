// Deterministic, fictional documents: page text and image-only PDFs for viewer QA.
export function samplePdf(pages = 2, imageOnly = false, owner = null) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  const kids = [];
  for (let page = 1; page <= pages; page++) {
    const id = objects.length + 1;
    kids.push(`${id} 0 R`);
    const contact =
      owner && page === 1
        ? `0 -35 Td (Name: ${owner.name}) Tj 0 -25 Td (${owner.email}) Tj 0 -25 Td (Summary: Fictional applicant) Tj `
        : '';
    const content = imageOnly
      ? 'q 150 0 0 150 50 600 cm BI /W 1 /H 1 /CS /RGB /BPC 8 /F /ASCIIHexDecode ID 087e79> EI Q'
      : `BT /F1 16 Tf 50 780 Td (Synthetic CV page ${page}) Tj ${contact}0 -35 Td (React, SQL and communication - fictional test content.) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${id + 1} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    );
  }
  objects[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${pages} >>`;
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (const [i, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}
