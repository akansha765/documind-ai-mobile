import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { resolveMimeType, SUPPORTED_TYPES } from './ingest/extract.js';
import type { Providers } from './providers/index.js';
import { DocumentService } from './rag/documents.js';
import { buildPrompt, citedSources, SYSTEM_PROMPT } from './rag/prompt.js';
import { hybridSearch, type SearchHit } from './rag/search.js';

export interface BuildOptions {
  config: Config;
  db: Db;
  providers: Providers;
  logger?: boolean | object;
}

const Uuid = z.string().uuid();
const SearchBody = z.object({
  query: z.string().trim().min(1).max(2000),
  documentIds: z.array(Uuid).max(100).optional(),
  topK: z.number().int().min(1).max(20).optional(),
});
const AskBody = z.object({
  question: z.string().trim().min(1).max(2000),
  documentIds: z.array(Uuid).max(100).optional(),
});

export async function buildServer({ config, db, providers, logger }: BuildOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: logger ?? { level: config.LOG_LEVEL } });
  const docs = new DocumentService(db, providers.embedder, {
    chunkSize: config.CHUNK_SIZE,
    chunkOverlap: config.CHUNK_OVERLAP,
  });
  /** Background ingestion jobs, awaited on shutdown and by tests. */
  const jobs = new Set<Promise<unknown>>();

  await app.register(cors, { origin: config.CORS_ORIGIN === '*' ? true : config.CORS_ORIGIN.split(',') });
  await app.register(multipart, { limits: { fileSize: config.MAX_UPLOAD_MB * 1024 * 1024, files: 1 } });

  app.addHook('onRequest', async (req, reply) => {
    if (req.url === '/health' || !config.AUTH_TOKEN) return;
    if (!isAuthorized(req, config.AUTH_TOKEN)) {
      return reply.code(401).send({ error: 'unauthorized', message: 'Invalid or missing token' });
    }
  });

  app.setErrorHandler((err: Error & { statusCode?: number; code?: string }, _req, reply) => {
    if (err instanceof z.ZodError) {
      return reply.code(400).send({ error: 'bad_request', message: err.issues.map((i) => i.message).join('; ') });
    }
    if (err.code === 'FST_REQ_FILE_TOO_LARGE') {
      return reply.code(413).send({ error: 'file_too_large', message: `Files must be under ${config.MAX_UPLOAD_MB} MB` });
    }
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status === 500) app.log.error(err);
    return reply.code(status).send({ error: status === 500 ? 'internal' : 'bad_request', message: err.message });
  });

  app.addHook('onClose', async () => {
    await Promise.allSettled([...jobs]);
  });

  app.decorate('waitForIngestion', () => Promise.allSettled([...jobs]).then(() => undefined));

  app.get('/health', async () => ({
    status: 'ok',
    database: db.kind,
    providers: { llm: providers.llm.name, embeddings: providers.embedder.name },
  }));

  // ---------- documents ----------

  app.post('/v1/documents', async (req, reply) => {
    const file = await req.file();
    if (!file) return reply.code(400).send({ error: 'bad_request', message: 'Send the file as multipart field "file"' });
    const data = await file.toBuffer();
    const mimeType = resolveMimeType(file.filename, file.mimetype);
    if (!SUPPORTED_TYPES[mimeType]) {
      return reply.code(415).send({ error: 'unsupported_type', message: 'Upload a PDF, TXT or Markdown file' });
    }
    const titleField = file.fields.title as { value?: unknown } | undefined;
    const title =
      (typeof titleField?.value === 'string' && titleField.value.trim()) || file.filename.replace(/\.[^.]+$/, '');

    const doc = await docs.create({ title, filename: file.filename, mimeType, byteSize: data.byteLength });
    const job = docs.ingest(doc.id, data, mimeType).finally(() => jobs.delete(job));
    jobs.add(job);
    return reply.code(202).send(doc);
  });

  app.get('/v1/documents', async () => ({ documents: await docs.list() }));

  app.get('/v1/documents/:id', async (req, reply) => {
    const id = Uuid.safeParse((req.params as { id: string }).id);
    const doc = id.success ? await docs.get(id.data) : null;
    return doc ?? reply.code(404).send({ error: 'not_found', message: 'Document not found' });
  });

  app.delete('/v1/documents/:id', async (req, reply) => {
    const id = Uuid.safeParse((req.params as { id: string }).id);
    const removed = id.success ? await docs.remove(id.data) : false;
    return removed ? reply.code(204).send() : reply.code(404).send({ error: 'not_found', message: 'Document not found' });
  });

  // ---------- retrieval ----------

  const search = (query: string, documentIds?: string[], topK = config.TOP_K) =>
    hybridSearch(db, providers.embedder, query, { topK, maxPerDocument: config.MAX_CHUNKS_PER_DOC, documentIds });

  app.post('/v1/search', async (req) => {
    const body = SearchBody.parse(req.body);
    return { results: await search(body.query, body.documentIds, body.topK) };
  });

  /**
   * Retrieval-augmented answer, streamed as Server-Sent Events:
   *   event: sources  -> the numbered passages the answer may cite
   *   event: delta    -> answer text as it is generated
   *   event: done     -> cited source numbers and timings
   *   event: error    -> if the model fails mid-stream
   */
  app.post('/v1/ask', async (req, reply) => {
    const body = AskBody.parse(req.body);
    const started = Date.now();
    const hits = await search(body.question, body.documentIds);
    const retrievalMs = Date.now() - started;

    const controller = new AbortController();
    req.raw.on('close', () => controller.abort());
    reply.hijack();
    reply.raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...corsHeaders(req),
    });
    const send = (event: string, data: unknown) => {
      if (!reply.raw.writableEnded) reply.raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    send('sources', hits.map(toSource));
    let answer = '';
    let firstTokenMs: number | null = null;
    try {
      if (hits.length === 0) {
        answer = "I couldn't find anything about that in your documents. Try different words or upload more files.";
        send('delta', { text: answer });
      } else {
        for await (const text of providers.llm.stream({
          system: SYSTEM_PROMPT,
          prompt: buildPrompt(body.question, hits),
          signal: controller.signal,
        })) {
          firstTokenMs ??= Date.now() - started;
          answer += text;
          send('delta', { text });
        }
      }
      send('done', {
        cited: citedSources(answer).filter((n) => n >= 1 && n <= hits.length),
        timings: { retrievalMs, firstTokenMs, totalMs: Date.now() - started },
      });
    } catch (err) {
      if (!controller.signal.aborted) {
        app.log.error(err);
        send('error', { error: 'llm_failed', message: err instanceof Error ? err.message : 'Model error' });
      }
    } finally {
      reply.raw.end();
    }
  });

  return app;
}

function toSource(h: SearchHit, i: number) {
  return {
    n: i + 1,
    documentId: h.documentId,
    documentTitle: h.documentTitle,
    page: h.page,
    snippet: h.content.length > 400 ? h.content.slice(0, 397).trimEnd() + '…' : h.content,
    score: Number(h.score.toFixed(5)),
    matchedBy: [h.vectorRank ? 'semantic' : null, h.keywordRank ? 'keyword' : null].filter(Boolean),
  };
}

function corsHeaders(req: FastifyRequest): Record<string, string> {
  const origin = req.headers.origin;
  return origin ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : {};
}

function isAuthorized(req: FastifyRequest, token: string): boolean {
  const query = req.query as Record<string, string | undefined>;
  const given = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? query.token;
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

declare module 'fastify' {
  interface FastifyInstance {
    /** Resolves when all background ingestion jobs have finished. */
    waitForIngestion(): Promise<void>;
  }
}
