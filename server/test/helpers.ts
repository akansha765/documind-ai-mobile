import type { FastifyInstance } from 'fastify';
import { loadConfig } from '../src/config.js';
import { createDb, type Db } from '../src/db/index.js';
import { HashingEmbedder } from '../src/providers/embeddings.js';
import { MockLlm } from '../src/providers/llm.js';
import { buildServer } from '../src/server.js';

export { makePdf, SAMPLE_DOCS } from '../scripts/samples.js';

export interface TestApp {
  app: FastifyInstance;
  db: Db;
}

export async function startTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  const config = loadConfig({
    LOG_LEVEL: 'silent',
    EMBEDDING_DIMS: '256',
    CHUNK_SIZE: '400',
    CHUNK_OVERLAP: '60',
    ...(process.env.TEST_DATABASE_URL ? { DATABASE_URL: process.env.TEST_DATABASE_URL } : {}),
    ...env,
  });
  const db = await createDb(config);
  // CI also runs this suite against a real Postgres + pgvector server.
  if (config.DATABASE_URL) await db.query('TRUNCATE documents CASCADE');
  const app = await buildServer({
    config,
    db,
    providers: { embedder: new HashingEmbedder(config.EMBEDDING_DIMS), llm: new MockLlm(0) },
    logger: false,
  });
  await app.ready();
  return { app, db };
}

/** Builds a multipart/form-data body for app.inject(). */
export function multipartBody(filename: string, content: Buffer, mime: string, fields: Record<string, string> = {}) {
  const boundary = '----documind' + Math.random().toString(16).slice(2);
  const parts: Buffer[] = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  }
  parts.push(
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`,
    ),
    content,
    Buffer.from(`\r\n--${boundary}--\r\n`),
  );
  return { payload: Buffer.concat(parts), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

/** Parses an SSE response body into [event, data] pairs. */
export function parseSse(body: string): Array<{ event: string; data: unknown }> {
  return body
    .split('\n\n')
    .filter((b) => b.trim())
    .map((block) => {
      const event = /^event: (.*)$/m.exec(block)?.[1] ?? 'message';
      const data = /^data: (.*)$/m.exec(block)?.[1] ?? 'null';
      return { event, data: JSON.parse(data) as unknown };
    });
}
