/**
 * Builds a valid multi-page PDF (Helvetica text) in memory, so tests exercise
 * real PDF parsing without binary fixtures in the repo.
 */
export function makePdf(pages: string[][]): Buffer {
  const objects: string[] = [];
  const add = (body: string) => objects.push(body) && objects.length;
  const catalogId = add('');
  const pagesId = add('');
  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds: number[] = [];
  for (const lines of pages) {
    const escape = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const text = lines.map((l, i) => `BT /F1 11 Tf 50 ${760 - i * 16} Td (${escape(l)}) Tj ET`).join('\n');
    const contentId = add(`<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`);
    pageIds.push(
      add(
        `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 612 792] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`,
      ),
    );
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

export const SAMPLE_DOCS = {
  handbook: {
    filename: 'employee-handbook.pdf',
    pages: [
      [
        'Employee Handbook 2026',
        'Annual leave: full-time employees receive 24 days of paid annual leave per year.',
        'Unused leave can be carried over up to a maximum of 5 days into the next year.',
      ],
      [
        'Remote work policy',
        'Employees may work remotely up to three days per week with manager approval.',
        'Core collaboration hours are 11:00 to 16:00 India Standard Time.',
      ],
    ],
  },
  travel: {
    filename: 'travel-policy.md',
    text: `# Travel and Expenses Policy

Domestic flights must be booked in economy class at least 14 days in advance.

Hotel stays are reimbursed up to INR 7,500 per night in metro cities.

Expense claims must be submitted within 30 days of travel with itemised receipts.`,
  },
  product: {
    filename: 'voxai-spec.txt',
    text: `VoxAI Product Specification

VoxAI streams speech-to-text, a language model and text-to-speech so answers start playing within about one second.

The mobile client is built with Expo and React Native. Barge-in lets users interrupt the assistant mid-sentence.`,
  },
};
