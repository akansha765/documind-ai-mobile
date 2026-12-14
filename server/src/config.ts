import { z } from 'zod';

const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(8788),
  HOST: z.string().default('0.0.0.0'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),

  /** Postgres with pgvector. When empty, an embedded Postgres (PGlite) is used instead. */
  DATABASE_URL: z.string().optional(),
  /** Where the embedded database keeps its files. Empty = in memory (lost on restart). */
  PGLITE_DATA_DIR: z.string().optional(),

  LLM_PROVIDER: z.enum(['openai', 'anthropic', 'mock']).default('mock'),
  EMBEDDINGS_PROVIDER: z.enum(['openai', 'mock']).default('mock'),
  OPENAI_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_LLM_MODEL: z.string().default('gpt-5.4-mini'),
  ANTHROPIC_LLM_MODEL: z.string().default('claude-haiku-5-5'),
  EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  /** Must match the embedding model (1536 for text-embedding-3-small). Fixed once the table exists. */
  EMBEDDING_DIMS: z.coerce.number().int().min(8).max(4096).default(1536),

  CHUNK_SIZE: z.coerce.number().int().min(200).max(4000).default(900),
  CHUNK_OVERLAP: z.coerce.number().int().min(0).max(1000).default(150),
  /** Sources passed to the model per question. */
  TOP_K: z.coerce.number().int().min(1).max(20).default(6),
  /** At most this many sources from one document, so answers draw on the whole library. */
  MAX_CHUNKS_PER_DOC: z.coerce.number().int().min(1).max(20).default(3),
  MAX_UPLOAD_MB: z.coerce.number().positive().max(100).default(20),

  AUTH_TOKEN: z.string().optional(),
  CORS_ORIGIN: z.string().default('*'),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  const cfg = parsed.data;
  if ((cfg.LLM_PROVIDER === 'openai' || cfg.EMBEDDINGS_PROVIDER === 'openai') && !cfg.OPENAI_API_KEY) {
    throw new Error('OPENAI_API_KEY is required when LLM_PROVIDER or EMBEDDINGS_PROVIDER is "openai"');
  }
  if (cfg.LLM_PROVIDER === 'anthropic' && !cfg.ANTHROPIC_API_KEY) {
    throw new Error('ANTHROPIC_API_KEY is required when LLM_PROVIDER is "anthropic"');
  }
  if (cfg.CHUNK_OVERLAP >= cfg.CHUNK_SIZE) throw new Error('CHUNK_OVERLAP must be smaller than CHUNK_SIZE');
  return cfg;
}
