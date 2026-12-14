import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { HashingEmbedder, tokenize } from '../src/providers/embeddings.js';
import { MockLlm } from '../src/providers/llm.js';
import { capPerDocument, rrfFuse } from '../src/rag/fusion.js';
import { buildPrompt, citedSources } from '../src/rag/prompt.js';
import type { SearchHit } from '../src/rag/search.js';

const cos = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i]!, 0);

describe('rrfFuse', () => {
  it('rewards items ranked by both retrievers', () => {
    const fused = rrfFuse([
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [{ id: 'c' }, { id: 'd' }, { id: 'a' }],
    ]);
    expect(fused.map((x) => x.id).slice(0, 2)).toEqual(['a', 'c']);
    expect(fused).toHaveLength(4);
    expect(fused[0]!.score).toBeCloseTo(1 / 61 + 1 / 63);
  });

  it('handles empty lists', () => {
    expect(rrfFuse([[], []])).toEqual([]);
  });
});

describe('capPerDocument', () => {
  it('limits results per document and overall', () => {
    const items = ['d1', 'd1', 'd1', 'd2', 'd1', 'd3', 'd2'].map((documentId, i) => ({ documentId, i }));
    const out = capPerDocument(items, 2, 5);
    expect(out.map((x) => x.documentId)).toEqual(['d1', 'd1', 'd2', 'd3', 'd2']);
  });
});

describe('HashingEmbedder', () => {
  it('is deterministic, normalised, and puts similar texts closer', async () => {
    const e = new HashingEmbedder(256);
    const [q, close, far, again] = await e.embed([
      'how many days of annual leave',
      'employees receive 24 days of paid annual leave',
      'hotel stays are reimbursed in metro cities',
      'how many days of annual leave',
    ]);
    expect(q).toEqual(again);
    expect(Math.hypot(...q!)).toBeCloseTo(1);
    expect(cos(q!, close!)).toBeGreaterThan(cos(q!, far!));
  });

  it('drops stop words', () => {
    expect(tokenize('What is the refund policy?')).toEqual(['refund', 'policy']);
  });
});

const hit = (n: number, title: string, page: number, content: string): SearchHit => ({
  id: String(n),
  documentId: `doc-${title}`,
  documentTitle: title,
  page,
  content,
  score: 1,
  vectorRank: 1,
  keywordRank: null,
});

describe('prompt', () => {
  it('numbers sources with document and page', () => {
    const p = buildPrompt('What is the leave policy?', [hit(1, 'Handbook', 3, 'Leave is 24 days.'), hit(2, 'FAQ', 1, 'Ask HR.')]);
    expect(p).toContain('[1] Handbook, page 3\nLeave is 24 days.');
    expect(p).toContain('[2] FAQ, page 1\nAsk HR.');
    expect(p.endsWith('Question: What is the leave policy?')).toBe(true);
  });

  it('extracts cited source numbers', () => {
    expect(citedSources('Leave is 24 days [1][3]. HR handles it [1].')).toEqual([1, 3]);
  });

  it('mock model answers each part of the question with citations', async () => {
    const sources = [hit(1, 'Handbook', 3, 'Leave is 24 days. More text.'), hit(2, 'FAQ', 1, 'Ask HR first.')];
    const answer = async (q: string) => {
      let out = '';
      for await (const t of new MockLlm(0).stream({ system: '', prompt: buildPrompt(q, sources) })) out += t;
      return out;
    };
    const both = await answer('How much leave, and who do I ask (HR)?');
    expect(both).toContain('Leave is 24 days. [1]');
    expect(both).toContain('Ask HR first. [2]');
    // A source that adds nothing new to the answer is left out.
    expect(await answer('How much leave?')).not.toContain('[2]');
  });
});

describe('loadConfig', () => {
  it('defaults to embedded Postgres and mock providers', () => {
    const c = loadConfig({});
    expect(c.DATABASE_URL).toBeUndefined();
    expect(c.LLM_PROVIDER).toBe('mock');
    expect(c.EMBEDDINGS_PROVIDER).toBe('mock');
  });

  it('validates provider keys and chunk settings', () => {
    expect(() => loadConfig({ EMBEDDINGS_PROVIDER: 'openai' })).toThrow(/OPENAI_API_KEY/);
    expect(() => loadConfig({ LLM_PROVIDER: 'anthropic' })).toThrow(/ANTHROPIC_API_KEY/);
    expect(() => loadConfig({ CHUNK_SIZE: '300', CHUNK_OVERLAP: '300' })).toThrow(/CHUNK_OVERLAP/);
  });
});
