# Architecture

DocuMind answers questions from a whole library of documents and shows exactly where each answer came from.
The two hard parts are **retrieval quality across many documents** and **trustworthy, checkable answers**.

## System overview

```mermaid
flowchart LR
    subgraph Phone["📱 Expo app"]
        LIB[Library tab<br/>upload · status polling] --> API[DocuMindClient]
        ASK[Ask tab<br/>scope chips · streamed answer] --> API
        API --> SSE[SSE parser]
    end

    subgraph Server["🖥️ Fastify API"]
        UP["POST /v1/documents"] --> ING[Ingestion job<br/>extract → chunk → embed]
        ING --> PG[(Postgres + pgvector<br/>documents · chunks)]
        Q["POST /v1/ask"] --> HS[Hybrid search]
        HS --> PG
        HS --> RRF[RRF fusion +<br/>per-document cap]
        RRF --> LLM[LLM stream<br/>OpenAI · Anthropic]
    end

    API <== HTTP + Server-Sent Events ==> UP
    API <==> Q
```

## Ingestion

```mermaid
sequenceDiagram
    participant A as App
    participant S as Server
    participant DB as Postgres
    participant E as Embeddings
    A->>S: POST /v1/documents (multipart)
    S->>DB: insert document (status = processing)
    S-->>A: 202 Accepted + document
    Note over S: background job
    S->>S: extract text page by page (unpdf)
    S->>S: chunk (≈900 chars, 150 overlap, never across pages)
    S->>E: embed chunks in batches
    S->>DB: insert chunks (embedding + generated tsvector)
    S->>DB: status = ready (or failed + reason)
    A->>S: GET /v1/documents (polls while processing)
```

## Answering a question

1. **Two retrievers run in parallel** over every ready document (or only the selected ones):
   - *Semantic*: cosine distance on pgvector embeddings, served by an HNSW index.
   - *Keyword*: Postgres full-text search on a generated `tsvector`, served by a GIN index. Any key word may match,
     ranked by `ts_rank_cd`, so multi-part questions still get keyword hits.
2. **Reciprocal Rank Fusion** merges the two ranked lists. It needs no score calibration, and a passage found by
   both retrievers rises to the top.
3. **Per-document cap** (default 3 passages per document, 6 in total) keeps one long document from crowding out the
   rest of the library.
4. The passages are numbered and sent to the model with instructions to cite every claim as `[n]` and to say when
   the sources don't contain the answer.
5. The response streams as Server-Sent Events: `sources` first (so the app can show where it is looking), then
   `delta` tokens, then `done` with the citations actually used and timings.

## Key design decisions

| Decision | Why |
| --- | --- |
| **Postgres + pgvector, not a separate vector DB** | Documents, chunks, embeddings and full-text search live in one database with transactions and `ON DELETE CASCADE`. Deleting a document removes it from search atomically. |
| **Hybrid retrieval** | Embeddings handle paraphrases ("time off" vs "annual leave"); full-text search handles exact terms that embeddings blur, such as amounts, codes and names ("INR 7,500"). |
| **Chunks never cross pages** | Every citation points at one page, so users can check it. |
| **Async ingestion with status** | Uploads return immediately with `202`; large PDFs don't block the request, and failures (for example a scanned PDF with no text layer) are stored as a readable error. |
| **Embedded Postgres for dev and tests** | With no `DATABASE_URL`, the server runs PGlite (Postgres compiled to WebAssembly, with pgvector), so the project runs with `npm run dev` and no Docker. CI runs the same tests against a real `pgvector/pgvector:pg17` server too. |
| **Mock providers** | A feature-hashing embedder and an extractive mock model make search and answers work without API keys, deterministically, which makes the end-to-end tests meaningful. |
| **Pure client logic** | The SSE parser, API client and answer state machine are plain TypeScript and unit-tested; the UI is a thin layer on top. |

## Data model

```sql
documents (id uuid, title, filename, mime_type, byte_size, pages, chunk_count,
           status 'processing'|'ready'|'failed', error, created_at)

chunks    (id bigserial, document_id → documents ON DELETE CASCADE, ord, page, content,
           embedding vector(1536),                      -- HNSW index, cosine ops
           tsv tsvector GENERATED ALWAYS AS (...) STORED -- GIN index)
```
