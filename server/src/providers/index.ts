import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import type { Config } from '../config.js';
import { HashingEmbedder, OpenAiEmbedder, type Embedder } from './embeddings.js';
import { AnthropicLlm, MockLlm, OpenAiLlm, type LlmProvider } from './llm.js';

export interface Providers {
  embedder: Embedder;
  llm: LlmProvider;
}

export function createProviders(cfg: Config): Providers {
  const openai = cfg.OPENAI_API_KEY ? new OpenAI({ apiKey: cfg.OPENAI_API_KEY }) : undefined;
  const embedder: Embedder =
    cfg.EMBEDDINGS_PROVIDER === 'openai'
      ? new OpenAiEmbedder(openai!, cfg.EMBEDDING_MODEL, cfg.EMBEDDING_DIMS)
      : new HashingEmbedder(cfg.EMBEDDING_DIMS);

  let llm: LlmProvider;
  if (cfg.LLM_PROVIDER === 'openai') llm = new OpenAiLlm(openai!, cfg.OPENAI_LLM_MODEL);
  else if (cfg.LLM_PROVIDER === 'anthropic')
    llm = new AnthropicLlm(new Anthropic({ apiKey: cfg.ANTHROPIC_API_KEY }), cfg.ANTHROPIC_LLM_MODEL);
  else llm = new MockLlm();

  return { embedder, llm };
}

export type { Embedder } from './embeddings.js';
export type { LlmProvider } from './llm.js';
