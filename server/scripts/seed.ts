/**
 * Uploads a few sample documents to a running DocuMind server, so you can try
 * library-wide questions straight away.
 *
 *   npm run seed                       # http://localhost:8788
 *   DOCUMIND_URL=http://host:8788 npm run seed
 */
import { makePdf, SAMPLE_DOCS } from './samples.js';

const base = process.env.DOCUMIND_URL ?? 'http://localhost:8788';
const token = process.env.AUTH_TOKEN;

async function upload(filename: string, data: Buffer, type: string, title?: string) {
  const form = new FormData();
  if (title) form.append('title', title);
  form.append('file', new Blob([new Uint8Array(data)], { type }), filename);
  const res = await fetch(`${base}/v1/documents`, {
    method: 'POST',
    body: form,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) throw new Error(`${filename}: ${res.status} ${await res.text()}`);
  const doc = (await res.json()) as { id: string; title: string };
  console.log(`uploaded ${doc.title} (${doc.id})`);
}

await upload(SAMPLE_DOCS.handbook.filename, makePdf(SAMPLE_DOCS.handbook.pages), 'application/pdf', 'Employee Handbook');
await upload(SAMPLE_DOCS.travel.filename, Buffer.from(SAMPLE_DOCS.travel.text), 'text/markdown', 'Travel & Expenses Policy');
await upload(SAMPLE_DOCS.product.filename, Buffer.from(SAMPLE_DOCS.product.text), 'text/plain', 'VoxAI Product Spec');
console.log('done: try asking "How many leave days do I get and what is the hotel limit?"');
