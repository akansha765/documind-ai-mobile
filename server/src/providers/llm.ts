import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import { tokenize } from './embeddings.js';

export interface LlmStreamRequest {
  system: string;
  prompt: string;
  signal?: AbortSignal;
}

export interface LlmProvider {
  readonly name: string;
  stream(req: LlmStreamRequest): AsyncIterable<string>;
}

export class OpenAiLlm implements LlmProvider {
  readonly name = 'openai-llm';
  constructor(
    private readonly client: OpenAI,
    private readonly model: string,
  ) {}

  async *stream(req: LlmStreamRequest): AsyncIterable<string> {
    const stream = await this.client.chat.completions.create(
      {
        model: this.model,
        stream: true,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.prompt },
        ],
      },
      { signal: req.signal },
    );
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) yield delta;
    }
  }
}

export class AnthropicLlm implements LlmProvider {
  readonly name = 'anthropic-llm';
  constructor(
    private readonly client: Anthropic,
    private readonly model: string,
    private readonly maxTokens = 1500,
  ) {}

  async *stream(req: LlmStreamRequest): AsyncIterable<string> {
    const stream = await this.client.messages.create(
      {
        model: this.model,
        max_tokens: this.maxTokens,
        system: req.system,
        messages: [{ role: 'user', content: req.prompt }],
        stream: true,
      },
      { signal: req.signal },
    );
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') yield event.delta.text;
    }
  }
}

/**
 * Key-free stand-in: answers with the most relevant sentence from each of the
 * first sources, with [n] citations, so the whole flow can be demoed and tested.
 */
export class MockLlm implements LlmProvider {
  readonly name = 'mock-llm';
  constructor(private readonly tokenDelayMs = 8) {}

  async *stream(req: LlmStreamRequest): AsyncIterable<string> {
    const sources = [...req.prompt.matchAll(/^\[(\d+)\] .*\n([\s\S]*?)(?=\n\n\[\d+\] |\n\nQuestion:)/gm)];
    const question = /Question: ([\s\S]*)$/.exec(req.prompt)?.[1] ?? '';
    // Each source answers the part of the question the earlier ones did not cover.
    const remaining = new Set(tokenize(question));
    const parts: string[] = [];
    for (const [, n, body] of sources.slice(0, 3)) {
      const sentence = bestSentence(body ?? '', remaining);
      const adds = tokenize(sentence).filter((w) => remaining.has(w));
      if (parts.length && adds.length === 0) continue; // nothing new to say
      for (const w of adds) remaining.delete(w);
      parts.push(`${sentence} [${n}]`);
    }
    const answer = sources.length
      ? 'Here is what your documents say (mock mode). ' + parts.join(' ')
      : "I couldn't find anything about that in your documents.";
    for (const token of answer.match(/\S+\s*/g) ?? []) {
      if (req.signal?.aborted) return;
      await new Promise((r) => setTimeout(r, this.tokenDelayMs));
      yield token;
    }
  }
}

/** The sentence sharing the most words with the question (ties go to the earliest). */
function bestSentence(text: string, words: Set<string>): string {
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.replace(/^#+\s*/, '').trim())
    .filter(Boolean);
  let best = sentences[0] ?? '';
  let bestScore = -1;
  for (const s of sentences) {
    const score = tokenize(s).filter((w) => words.has(w)).length;
    if (score > bestScore) [best, bestScore] = [s, score];
  }
  return best.length > 220 ? best.slice(0, 217).trimEnd() + '…' : best;
}
