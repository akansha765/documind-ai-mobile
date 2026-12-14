import { describe, expect, it } from 'vitest';
import { chunkPages } from '../src/ingest/chunker.js';
import { extractPages, resolveMimeType, UnsupportedFileError } from '../src/ingest/extract.js';
import { makePdf } from './helpers.js';

describe('extractPages', () => {
  it('reads PDFs page by page', async () => {
    const pdf = makePdf([['First page about refunds.'], ['Second page about shipping.']]);
    const pages = await extractPages(pdf, 'application/pdf');
    expect(pages.map((p) => p.page)).toEqual([1, 2]);
    expect(pages[0]!.text).toContain('refunds');
    expect(pages[1]!.text).toContain('shipping');
  });

  it('reads text and markdown as one page and normalises whitespace', async () => {
    const pages = await extractPages(Buffer.from('Hello\r\n\r\n\r\n\r\nworld   again'), 'text/markdown');
    expect(pages).toEqual([{ page: 1, text: 'Hello\n\nworld again' }]);
  });

  it('rejects unsupported types', async () => {
    await expect(extractPages(Buffer.from('x'), 'image/png')).rejects.toBeInstanceOf(UnsupportedFileError);
  });

  it('infers mime types from file names', () => {
    expect(resolveMimeType('notes.MD', 'application/octet-stream')).toBe('text/markdown');
    expect(resolveMimeType('report.pdf')).toBe('application/pdf');
    expect(resolveMimeType('a.txt', 'text/plain')).toBe('text/plain');
  });
});

describe('chunkPages', () => {
  const para = (n: number) =>
    Array.from({ length: n }, (_, i) => `Sentence number ${i} talks about topic ${i % 7}.`).join(' ');

  it('keeps chunks within the size limit and never crosses pages', () => {
    const chunks = chunkPages(
      [
        { page: 1, text: para(40) },
        { page: 2, text: para(10) },
      ],
      300,
      50,
    );
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.content.length).toBeLessThanOrEqual(300);
    expect(new Set(chunks.map((c) => c.page))).toEqual(new Set([1, 2]));
    expect(chunks.map((c) => c.ord)).toEqual(chunks.map((_, i) => i));
  });

  it('breaks on sentence boundaries and overlaps neighbouring chunks', () => {
    const chunks = chunkPages([{ page: 1, text: para(30) }], 300, 80);
    for (const c of chunks.slice(0, -1)) expect(c.content.endsWith('.')).toBe(true);
    const tail = chunks[0]!.content.slice(-30);
    expect(chunks[1]!.content.includes(tail.split(' ').slice(-2).join(' '))).toBe(true);
  });

  it('prefers paragraph breaks', () => {
    const text = `${'Alpha '.repeat(30).trim()}.\n\n${'Beta '.repeat(30).trim()}.`;
    const chunks = chunkPages([{ page: 1, text }], 250, 20);
    expect(chunks[0]!.content.startsWith('Alpha')).toBe(true);
    expect(chunks[0]!.content.includes('Beta')).toBe(false);
  });

  it('handles empty pages and short text', () => {
    expect(chunkPages([{ page: 1, text: '' }], 300, 50)).toEqual([]);
    expect(chunkPages([{ page: 3, text: 'Short.' }], 300, 50)).toEqual([{ ord: 0, page: 3, content: 'Short.' }]);
  });
});
