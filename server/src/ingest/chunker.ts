import type { PageText } from './extract.js';

export interface Chunk {
  ord: number;
  page: number;
  content: string;
}

/**
 * Splits page text into overlapping chunks of roughly `size` characters.
 *
 * - Chunks never cross a page boundary, so every citation points at one page.
 * - Breaks prefer paragraph ends, then sentence ends, then spaces.
 * - Each chunk repeats the last `overlap` characters of the previous one
 *   (from a word boundary) so facts split across a boundary are still found.
 */
export function chunkPages(pages: PageText[], size: number, overlap: number): Chunk[] {
  if (overlap >= size) throw new Error('overlap must be smaller than size');
  const chunks: Chunk[] = [];
  for (const { page, text } of pages) {
    let start = 0;
    while (start < text.length) {
      let end = Math.min(text.length, start + size);
      if (end < text.length) end = findBreak(text, start, end, size);
      const content = text.slice(start, end).trim();
      if (content) chunks.push({ ord: chunks.length, page, content });
      if (end >= text.length) break;
      // Step back for overlap, but always move forward and start on a word.
      let next = Math.max(end - overlap, start + 1);
      const space = text.indexOf(' ', next);
      if (space !== -1 && space < end) next = space + 1;
      start = next;
    }
  }
  return chunks;
}

function findBreak(text: string, start: number, end: number, size: number): number {
  const minEnd = start + Math.floor(size * 0.5);
  const window = text.slice(minEnd, end);
  const candidates = [
    window.lastIndexOf('\n\n'),
    Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '), window.lastIndexOf('.\n')),
    window.lastIndexOf(' '),
  ];
  for (const [i, idx] of candidates.entries()) {
    if (idx !== -1) return minEnd + idx + (i === 2 ? 0 : 1);
  }
  return end;
}
