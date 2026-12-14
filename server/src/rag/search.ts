import { toVectorLiteral, type Db } from '../db/index.js';
import { tokenize, type Embedder } from '../providers/embeddings.js';
import { capPerDocument, rrfFuse } from './fusion.js';

export interface SearchOptions {
  topK: number;
  maxPerDocument: number;
  /** Restrict to these documents. Empty or missing = the whole library. */
  documentIds?: string[];
  /** Candidates fetched from each retriever before fusion. */
  candidates?: number;
}

export interface SearchHit {
  id: string;
  documentId: string;
  documentTitle: string;
  page: number;
  content: string;
  /** Fused RRF score (higher is better). */
  score: number;
  /** 1-based rank in each retriever, or null if that retriever missed it. */
  vectorRank: number | null;
  keywordRank: number | null;
}

interface Row {
  id: string;
  document_id: string;
  title: string;
  page: number;
  content: string;
}

/**
 * Hybrid retrieval across every ready document:
 *   1. semantic: cosine distance on pgvector embeddings (HNSW index)
 *   2. lexical: Postgres full-text search (GIN index), good at names, codes and exact terms
 * The two ranked lists are merged with Reciprocal Rank Fusion, then capped per document.
 */
export async function hybridSearch(db: Db, embedder: Embedder, query: string, opts: SearchOptions): Promise<SearchHit[]> {
  const candidates = opts.candidates ?? Math.max(opts.topK * 5, 30);
  const docFilter = opts.documentIds?.length ? opts.documentIds : null;
  const [queryEmbedding] = await embedder.embed([query]);
  // Match any meaningful word (ranked by how many and how close), not all of them,
  // so long multi-part questions still get keyword hits.
  const keywordQuery = [...new Set(tokenize(query))].join(' or ');

  const baseSelect = `SELECT c.id::text AS id, c.document_id::text AS document_id, d.title, c.page, c.content
                      FROM chunks c JOIN documents d ON d.id = c.document_id
                      WHERE d.status = 'ready' AND ($2::uuid[] IS NULL OR c.document_id = ANY($2::uuid[]))`;

  const [vectorRows, keywordRows] = await Promise.all([
    db.query<Row>(`${baseSelect} ORDER BY c.embedding <=> $1::vector LIMIT $3`, [
      toVectorLiteral(queryEmbedding!),
      docFilter,
      candidates,
    ]),
    keywordQuery
      ? db.query<Row>(
          `${baseSelect} AND c.tsv @@ websearch_to_tsquery('english', $1)
           ORDER BY ts_rank_cd(c.tsv, websearch_to_tsquery('english', $1)) DESC LIMIT $3`,
          [keywordQuery, docFilter, candidates],
        )
      : Promise.resolve({ rows: [] as Row[] }),
  ]);

  const toItem = (r: Row) => ({ id: r.id, documentId: r.document_id, documentTitle: r.title, page: r.page, content: r.content });
  const vectorList = vectorRows.rows.map(toItem);
  const keywordList = keywordRows.rows.map(toItem);
  const vRank = new Map(vectorList.map((x, i) => [x.id, i + 1]));
  const kRank = new Map(keywordList.map((x, i) => [x.id, i + 1]));

  const fused = rrfFuse([vectorList, keywordList]).map((x) => ({
    ...x,
    vectorRank: vRank.get(x.id) ?? null,
    keywordRank: kRank.get(x.id) ?? null,
  }));
  return capPerDocument(fused, opts.maxPerDocument, opts.topK);
}
