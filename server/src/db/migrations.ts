import type { Db } from './index.js';

/**
 * Idempotent schema. Each chunk stores both an embedding (for semantic search)
 * and a generated tsvector (for keyword search), so one query can rank both.
 */
export async function migrate(db: Db, dims: number): Promise<void> {
  const statements = [
    `CREATE EXTENSION IF NOT EXISTS vector`,
    `CREATE TABLE IF NOT EXISTS documents (
       id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
       title       text NOT NULL,
       filename    text NOT NULL,
       mime_type   text NOT NULL,
       byte_size   integer NOT NULL,
       pages       integer NOT NULL DEFAULT 0,
       chunk_count integer NOT NULL DEFAULT 0,
       status      text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'ready', 'failed')),
       error       text,
       created_at  timestamptz NOT NULL DEFAULT now()
     )`,
    `CREATE TABLE IF NOT EXISTS chunks (
       id          bigserial PRIMARY KEY,
       document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
       ord         integer NOT NULL,
       page        integer NOT NULL,
       content     text NOT NULL,
       embedding   vector(${dims}) NOT NULL,
       tsv         tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED
     )`,
    `CREATE INDEX IF NOT EXISTS chunks_document_idx ON chunks(document_id)`,
    `CREATE INDEX IF NOT EXISTS chunks_tsv_idx ON chunks USING gin(tsv)`,
    `CREATE INDEX IF NOT EXISTS chunks_embedding_idx ON chunks USING hnsw (embedding vector_cosine_ops)`,
  ];
  for (const sql of statements) await db.query(sql);
}
