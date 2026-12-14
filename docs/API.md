# API reference

Base URL: `http://<host>:8788`. When the server sets `AUTH_TOKEN`, send `Authorization: Bearer <token>`
(all routes except `/health`). Errors are JSON: `{ "error": "<code>", "message": "<text>" }`.

## `GET /health`

```json
{ "status": "ok", "database": "postgres", "providers": { "llm": "anthropic-llm", "embeddings": "openai-embeddings" } }
```

## Documents

### `POST /v1/documents`

Multipart upload. Fields: `file` (PDF, TXT or Markdown) and optional `title`.
Returns **202** with the document in `processing` state; text extraction, chunking and embedding continue in the background.

```bash
curl -F file=@handbook.pdf -F title="Employee Handbook" http://localhost:8788/v1/documents
```

```json
{ "id": "9a90…", "title": "Employee Handbook", "filename": "handbook.pdf", "mimeType": "application/pdf",
  "byteSize": 182044, "pages": 0, "chunkCount": 0, "status": "processing", "error": null, "createdAt": "…" }
```

Errors: `415 unsupported_type`, `413 file_too_large`.

### `GET /v1/documents`

`{ "documents": [ …document… ] }`, newest first. Poll this while any document is `processing`.

### `GET /v1/documents/:id` · `DELETE /v1/documents/:id`

Delete returns **204** and removes the document's passages from search.

## Search

### `POST /v1/search`

```json
{ "query": "hotel limit in metro cities", "documentIds": ["…"], "topK": 6 }
```

`documentIds` is optional: omit it to search the whole library.

```json
{ "results": [ { "id": "12", "documentId": "e4b5…", "documentTitle": "Travel & Expenses Policy", "page": 1,
  "content": "Hotel stays are reimbursed up to INR 7,500 per night in metro cities.",
  "score": 0.03252, "vectorRank": 1, "keywordRank": 1 } ] }
```

`vectorRank` and `keywordRank` show which retriever found each passage (`null` = not found by that one).

## Ask

### `POST /v1/ask` (Server-Sent Events)

```json
{ "question": "How many leave days do I get and what is the hotel limit?", "documentIds": ["…"] }
```

The response is `text/event-stream`:

```text
event: sources
data: [{"n":1,"documentId":"9a90…","documentTitle":"Employee Handbook","page":1,"snippet":"…","score":0.0328,"matchedBy":["semantic","keyword"]}, …]

event: delta
data: {"text":"Full-time employees get 24 days "}

event: delta
data: {"text":"of paid leave [1]. Hotels are reimbursed up to INR 7,500 per night [2]."}

event: done
data: {"cited":[1,2],"timings":{"retrievalMs":18,"firstTokenMs":410,"totalMs":1630}}
```

If the model fails mid-answer, an `event: error` with `{ "error": "llm_failed", "message": "…" }` is sent instead of `done`.
If nothing relevant is found, `sources` is empty and the answer says so.
