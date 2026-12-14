import { createHash } from 'node:crypto';
import OpenAI from 'openai';

export interface Embedder {
  readonly name: string;
  readonly dims: number;
  embed(texts: string[]): Promise<number[][]>;
}

export class OpenAiEmbedder implements Embedder {
  readonly name = 'openai-embeddings';
  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
    readonly dims: number,
    private readonly batchSize = 96,
  ) {}

  async embed(texts: string[]): Promise<number[][]> {
    const out: number[][] = [];
    for (let i = 0; i < texts.length; i += this.batchSize) {
      const batch = texts.slice(i, i + this.batchSize);
      const res = await this.client.embeddings.create({ model: this.model, input: batch, dimensions: this.dims });
      out.push(...res.data.sort((a, b) => a.index - b.index).map((d) => d.embedding));
    }
    return out;
  }
}

const STOP_WORDS = new Set(
  'a an and are as at be by for from has have how i in is it its of on or that the this to was were what when where which who why will with you your do does did can'.split(' '),
);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => t.length > 1 && !STOP_WORDS.has(t));
}

/**
 * Deterministic "embedding" for tests and key-free demos: feature-hashed word
 * and word-pair counts, L2-normalised. Similar wording gives similar vectors,
 * so search behaves sensibly without calling an API.
 */
export class HashingEmbedder implements Embedder {
  readonly name = 'mock-embeddings';
  constructor(readonly dims: number) {}

  async embed(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.embedOne(t));
  }

  private embedOne(text: string): number[] {
    const v = new Array<number>(this.dims).fill(0);
    const tokens = tokenize(text).map(stem);
    const features = [...tokens, ...tokens.slice(1).map((t, i) => `${tokens[i]}_${t}`)];
    for (const f of features) {
      const h = createHash('md5').update(f).digest();
      const idx = h.readUInt32LE(0) % this.dims;
      v[idx]! += h[4]! & 1 ? 1 : -1;
    }
    const norm = Math.hypot(...v) || 1;
    return v.map((x) => x / norm);
  }
}

/** Very small suffix stripper so "refunds" and "refund" hash together. */
function stem(word: string): string {
  return word.replace(/(ing|edly|ed|es|s)$/, '') || word;
}
