<div align="center">

# 📚 DocuMind: Ask Your Whole Document Library

**A mobile RAG app that answers questions across all your documents, with page-level citations.**

Expo React Native app + Fastify API · Postgres/pgvector hybrid search · streamed answers from OpenAI or Claude

[![CI](https://github.com/akansha765/documind-ai-mobile/actions/workflows/ci.yml/badge.svg)](https://github.com/akansha765/documind-ai-mobile/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)
![Postgres](https://img.shields.io/badge/Postgres-pgvector-4169E1?logo=postgresql&logoColor=white)
![Fastify](https://img.shields.io/badge/Fastify-5-000000?logo=fastify&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)

</div>

<p align="center">
  <img src="docs/screenshots/01-ask.webp" width="200" alt="Ask screen" />
  <img src="docs/screenshots/02-library.webp" width="200" alt="Document library" />
  <img src="docs/screenshots/03-answer.webp" width="200" alt="Answer with citations from three documents" />
  <img src="docs/screenshots/04-sources.webp" width="200" alt="Tapping a citation highlights its source" />
</p>
<p align="center"><sub>Web build of the app running against the server in mock mode with three sample documents.</sub></p>

---

## The problem

Answers people need are usually spread across several documents: a handbook, a policy, a spec. Basic "chat with a
PDF" apps search one file at a time, rank passages by embeddings alone (which blurs exact amounts and names), and
give answers you can't check.

## The solution

- 🔎 **One question, whole library.** Every document is searched at once, or a chosen subset via filter chips.
- 🧠 **Hybrid retrieval.** Semantic search (pgvector, HNSW) and keyword search (Postgres full-text, GIN) run in
  parallel and are merged with **Reciprocal Rank Fusion**. A **per-document cap** keeps one long file from
  crowding out the others.
- 📌 **Page-level citations.** Chunks never cross pages, the model must cite `[n]`, and tapping a citation in the
  app jumps to the passage with its document and page.
- ⚡ **Streaming.** Sources arrive first, then the answer token by token over Server-Sent Events.
- 📥 **Async ingestion.** Uploads return at once; extraction, chunking and embedding run in the background with a
  status the app polls. Unreadable files fail with a clear reason.
- 🔌 **Pluggable AI.** OpenAI embeddings plus OpenAI or Claude for answers, or **mock mode** with no API keys.

## Architecture

```mermaid
flowchart LR
    APP["📱 Expo app"] -- "upload · list · delete" --> API["Fastify API"]
    APP -- "ask (SSE)" --> API
    API --> ING["extract → chunk → embed"]
    ING --> DB[("Postgres + pgvector")]
    API --> HS["semantic + keyword search"]
    HS --> DB
    HS --> RRF["RRF fusion · per-doc cap"]
    RRF --> LLM["LLM · cited answer"]
```

Details, sequence diagrams and design decisions: **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** ·
Endpoints and SSE format: **[docs/API.md](docs/API.md)**

## Tech stack

- **Mobile:** Expo SDK 58, React Native 0.88, TypeScript (strict), expo-document-picker, streaming `expo/fetch`
- **API:** Node.js 22, Fastify 5, zod, @fastify/multipart, unpdf (PDF text), pino
- **Data:** PostgreSQL + pgvector (HNSW) + full-text search (GIN). Embedded PGlite for dev and tests.
- **AI:** `text-embedding-3-small`, `gpt-5.4-mini` or `claude-haiku-5-5`. All configurable.
- **Quality:** Vitest (50 tests), ESLint, GitHub Actions (including a real pgvector service), Docker

## Getting started

### 1. Run the API

No database to install: without `DATABASE_URL` the server uses embedded Postgres.

```bash
cd server
npm install
cp .env.example .env     # mock mode, no API keys needed
npm run dev              # http://localhost:8788
npm run seed             # optional: upload three sample documents
```

For real answers, set in `server/.env`:

```bash
EMBEDDINGS_PROVIDER=openai
LLM_PROVIDER=anthropic   # or openai
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
```

Or run the API with a real Postgres + pgvector:

```bash
docker compose up --build
```

### 2. Run the app

```bash
cd mobile
npm install
cp .env.example .env     # set EXPO_PUBLIC_DOCUMIND_URL=http://<your-LAN-IP>:8788
npx expo start
```

Open it in Expo Go on your phone (same Wi-Fi), or press `w` for the web build.

## Testing

```bash
cd server && npm test   # 34 tests: PDF extraction, chunking, RRF, hybrid search, SSE answers, auth
cd mobile && npm test   # 16 tests: SSE parser, streaming API client, answer state machine
```

- End-to-end tests upload real PDFs (generated in code, so no binary fixtures), Markdown and text, then check
  ingestion, search across documents, document filtering, keyword matching of exact amounts, streamed answers with
  citations, deletion and auth.
- CI runs the server suite twice: on embedded Postgres and on a real `pgvector/pgvector:pg17` service.
- CI also lints, typechecks and bundles the app for Android and iOS, and builds and smoke-tests the Docker image.

## Configuration

| Variable | Default | Description |
| --- | --- | --- |
| `DATABASE_URL` | none (embedded) | Postgres with pgvector |
| `EMBEDDINGS_PROVIDER` / `LLM_PROVIDER` | `mock` | `openai` / `openai`, `anthropic` |
| `EMBEDDING_MODEL` · `EMBEDDING_DIMS` | `text-embedding-3-small` · `1536` | Dimensions are fixed once tables exist |
| `CHUNK_SIZE` · `CHUNK_OVERLAP` | `900` · `150` | Characters per passage and overlap |
| `TOP_K` · `MAX_CHUNKS_PER_DOC` | `6` · `3` | Sources per answer, and the per-document cap |
| `MAX_UPLOAD_MB` | `20` | Upload limit |
| `AUTH_TOKEN` | none | Bearer token required by the API |

Everything else is in [`server/.env.example`](server/.env.example).

## Project structure

```
documind-ai-mobile/
├── mobile/                  Expo app
│   ├── src/screens/         AskScreen, LibraryScreen
│   ├── src/lib/             API client, SSE parser, answer reducer (pure TS, unit-tested)
│   └── src/components/      AnswerText (citation chips), SourceCard, DocumentCard, ScopeChips
├── server/
│   ├── src/ingest/          extract (PDF/TXT/MD), chunker
│   ├── src/rag/             hybrid search, RRF fusion, prompt, document service
│   ├── src/providers/       embeddings + LLMs (OpenAI, Anthropic, mock)
│   ├── src/db/              Postgres / PGlite adapter + migrations
│   └── scripts/             seed data
├── docs/                    ARCHITECTURE.md, API.md, screenshots
└── .github/workflows/       CI, screenshot generation
```

## Roadmap

- [ ] DOCX and HTML import
- [ ] OCR for scanned PDFs and camera capture
- [ ] Re-ranking with a cross-encoder
- [ ] Conversation follow-ups that reuse earlier sources
- [ ] Per-user libraries with authentication

## License

[MIT](LICENSE) © Akansha Yatta
