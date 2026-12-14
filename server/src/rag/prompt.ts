import type { SearchHit } from './search.js';

export const SYSTEM_PROMPT = [
  'You are DocuMind, an assistant that answers questions using only the numbered sources provided.',
  'Cite every claim with the source number in square brackets, like [1] or [2][3].',
  'If the sources do not contain the answer, say so plainly instead of guessing.',
  'When sources from different documents disagree, point out the difference and cite both.',
  'Keep answers concise and well structured; short paragraphs or bullet points read best on a phone.',
].join(' ');

/** Builds the user prompt: numbered sources (with document and page) followed by the question. */
export function buildPrompt(question: string, hits: SearchHit[]): string {
  const sources = hits
    .map((h, i) => `[${i + 1}] ${h.documentTitle}, page ${h.page}\n${h.content.trim()}`)
    .join('\n\n');
  return `Sources:\n\n${sources || '(no matching sources)'}\n\nQuestion: ${question.trim()}`;
}

/** Source numbers actually cited in an answer, e.g. "… [1][3]" -> [1, 3]. */
export function citedSources(answer: string): number[] {
  return [...new Set([...answer.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
}
