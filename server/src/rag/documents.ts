import { toVectorLiteral, type Db } from '../db/index.js';
import { chunkPages } from '../ingest/chunker.js';
import { extractPages } from '../ingest/extract.js';
import type { Embedder } from '../providers/embeddings.js';

export interface DocumentRecord {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  pages: number;
  chunkCount: number;
  status: 'processing' | 'ready' | 'failed';
  error: string | null;
  createdAt: string;
}

interface DocRow {
  id: string;
  title: string;
  filename: string;
  mime_type: string;
  byte_size: number;
  pages: number;
  chunk_count: number;
  status: DocumentRecord['status'];
  error: string | null;
  created_at: Date | string;
}

const toRecord = (r: DocRow): DocumentRecord => ({
  id: r.id,
  title: r.title,
  filename: r.filename,
  mimeType: r.mime_type,
  byteSize: r.byte_size,
  pages: r.pages,
  chunkCount: r.chunk_count,
  status: r.status,
  error: r.error,
  createdAt: new Date(r.created_at).toISOString(),
});

export interface IngestOptions {
  chunkSize: number;
  chunkOverlap: number;
}

export class DocumentService {
  constructor(
    private readonly db: Db,
    private readonly embedder: Embedder,
    private readonly opts: IngestOptions,
  ) {}

  async create(input: { title: string; filename: string; mimeType: string; byteSize: number }): Promise<DocumentRecord> {
    const { rows } = await this.db.query<DocRow>(
      `INSERT INTO documents (title, filename, mime_type, byte_size) VALUES ($1, $2, $3, $4) RETURNING *`,
      [input.title, input.filename, input.mimeType, input.byteSize],
    );
    return toRecord(rows[0]!);
  }

  /**
   * Extract → chunk → embed → store. Runs after the upload request has returned,
   * so large PDFs don't block the client; the app polls the document's status.
   */
  async ingest(id: string, data: Buffer, mimeType: string): Promise<DocumentRecord> {
    try {
      const pages = await extractPages(data, mimeType);
      const chunks = chunkPages(pages, this.opts.chunkSize, this.opts.chunkOverlap);
      if (chunks.length === 0) throw new Error('No readable text found. Scanned PDFs need OCR first.');

      const embeddings = await this.embedder.embed(chunks.map((c) => c.content));
      // Insert in batches with one multi-row statement each.
      const batch = 50;
      for (let i = 0; i < chunks.length; i += batch) {
        const slice = chunks.slice(i, i + batch);
        const values: unknown[] = [];
        const tuples = slice.map((c, j) => {
          values.push(id, c.ord, c.page, c.content, toVectorLiteral(embeddings[i + j]!));
          const b = j * 5;
          return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}::vector)`;
        });
        await this.db.query(
          `INSERT INTO chunks (document_id, ord, page, content, embedding) VALUES ${tuples.join(', ')}`,
          values,
        );
      }
      const { rows } = await this.db.query<DocRow>(
        `UPDATE documents SET status = 'ready', pages = $2, chunk_count = $3, error = NULL WHERE id = $1 RETURNING *`,
        [id, pages.length, chunks.length],
      );
      return toRecord(rows[0]!);
    } catch (err) {
      await this.db.query(`DELETE FROM chunks WHERE document_id = $1`, [id]);
      const { rows } = await this.db.query<DocRow>(
        `UPDATE documents SET status = 'failed', error = $2 WHERE id = $1 RETURNING *`,
        [id, err instanceof Error ? err.message : String(err)],
      );
      return toRecord(rows[0]!);
    }
  }

  async list(): Promise<DocumentRecord[]> {
    const { rows } = await this.db.query<DocRow>(`SELECT * FROM documents ORDER BY created_at DESC`);
    return rows.map(toRecord);
  }

  async get(id: string): Promise<DocumentRecord | null> {
    const { rows } = await this.db.query<DocRow>(`SELECT * FROM documents WHERE id = $1`, [id]);
    return rows[0] ? toRecord(rows[0]) : null;
  }

  async remove(id: string): Promise<boolean> {
    const { rows } = await this.db.query(`DELETE FROM documents WHERE id = $1 RETURNING id`, [id]);
    return rows.length > 0;
  }
}
