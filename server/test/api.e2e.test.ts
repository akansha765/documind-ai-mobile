import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makePdf, multipartBody, parseSse, SAMPLE_DOCS, startTestApp, type TestApp } from './helpers.js';

let t: TestApp;
const ids: Record<string, string> = {};

async function upload(filename: string, content: Buffer, mime: string, fields?: Record<string, string>) {
  const { payload, headers } = multipartBody(filename, content, mime, fields);
  return t.app.inject({ method: 'POST', url: '/v1/documents', payload, headers });
}

beforeAll(async () => {
  t = await startTestApp();
  const h = await upload(SAMPLE_DOCS.handbook.filename, makePdf(SAMPLE_DOCS.handbook.pages), 'application/pdf', {
    title: 'Employee Handbook',
  });
  const tr = await upload(SAMPLE_DOCS.travel.filename, Buffer.from(SAMPLE_DOCS.travel.text), 'text/markdown');
  const p = await upload(SAMPLE_DOCS.product.filename, Buffer.from(SAMPLE_DOCS.product.text), 'text/plain');
  ids.handbook = h.json().id;
  ids.travel = tr.json().id;
  ids.product = p.json().id;
  await t.app.waitForIngestion();
}, 60_000);

afterAll(async () => {
  await t?.app.close();
  await t?.db.close();
});

describe('documents API', () => {
  it('accepts uploads asynchronously and finishes ingestion', async () => {
    const res = await t.app.inject({ method: 'GET', url: `/v1/documents/${ids.handbook}` });
    expect(res.json()).toMatchObject({
      title: 'Employee Handbook',
      mimeType: 'application/pdf',
      status: 'ready',
      pages: 2,
    });
    expect(res.json().chunkCount).toBeGreaterThan(0);
  });

  it('lists the library, newest first, with a title from the file name when none is given', async () => {
    const res = await t.app.inject({ method: 'GET', url: '/v1/documents' });
    const docs = res.json().documents as Array<{ title: string; status: string }>;
    expect(docs).toHaveLength(3);
    expect(docs.map((d) => d.title)).toContain('travel-policy');
    expect(docs.every((d) => d.status === 'ready')).toBe(true);
  });

  it('rejects unsupported file types', async () => {
    const res = await upload('photo.png', Buffer.from([1, 2, 3]), 'image/png');
    expect(res.statusCode).toBe(415);
  });

  it('marks unreadable files as failed instead of crashing', async () => {
    const res = await upload('broken.pdf', Buffer.from('%PDF-1.4 not really a pdf'), 'application/pdf');
    expect(res.statusCode).toBe(202);
    await t.app.waitForIngestion();
    const doc = (await t.app.inject({ method: 'GET', url: `/v1/documents/${res.json().id}` })).json();
    expect(doc.status).toBe('failed');
    expect(doc.error).toBeTruthy();
    await t.app.inject({ method: 'DELETE', url: `/v1/documents/${doc.id}` });
  });

  it('returns 404 for unknown or malformed ids', async () => {
    expect((await t.app.inject({ method: 'GET', url: '/v1/documents/not-a-uuid' })).statusCode).toBe(404);
    expect(
      (await t.app.inject({ method: 'GET', url: '/v1/documents/00000000-0000-4000-8000-000000000000' })).statusCode,
    ).toBe(404);
  });
});

describe('hybrid search across documents', () => {
  const search = async (query: string, extra: Record<string, unknown> = {}) =>
    (await t.app.inject({ method: 'POST', url: '/v1/search', payload: { query, ...extra } })).json().results as Array<{
      documentId: string;
      documentTitle: string;
      page: number;
      content: string;
      vectorRank: number | null;
      keywordRank: number | null;
    }>;

  it('finds the right document and page', async () => {
    const [top] = await search('how many days of annual leave do employees get');
    expect(top!.documentTitle).toBe('Employee Handbook');
    expect(top!.page).toBe(1);
    expect(top!.content).toContain('24 days');
  });

  it('finds content on later pages of a PDF', async () => {
    const [top] = await search('remote work days per week');
    expect(top!.documentId).toBe(ids.handbook);
    expect(top!.page).toBe(2);
  });

  it('uses keyword search for exact terms like amounts', async () => {
    const results = await search('INR 7,500 hotel');
    expect(results[0]!.documentId).toBe(ids.travel);
    expect(results[0]!.keywordRank).not.toBeNull();
  });

  it('can be restricted to selected documents', async () => {
    const results = await search('annual leave', { documentIds: [ids.travel, ids.product] });
    expect(results.every((r) => r.documentId !== ids.handbook)).toBe(true);
  });

  it('validates the request body', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/v1/search', payload: { query: '' } });
    expect(res.statusCode).toBe(400);
  });
});

describe('POST /v1/ask (streamed answer)', () => {
  it('streams sources, answer deltas and citations', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/ask',
      payload: { question: 'How long do I have to submit expense claims?' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');

    const events = parseSse(res.body);
    expect(events[0]!.event).toBe('sources');
    const sources = events[0]!.data as Array<{ n: number; documentTitle: string; page: number }>;
    expect(sources[0]!.documentTitle).toBe('travel-policy');

    const answer = events
      .filter((e) => e.event === 'delta')
      .map((e) => (e.data as { text: string }).text)
      .join('');
    expect(answer).toContain('30 days');
    expect(answer).toMatch(/\[1\]/);

    const done = events.at(-1)!;
    expect(done.event).toBe('done');
    expect((done.data as { cited: number[] }).cited).toContain(1);
  });

  it('draws on several documents for a library-wide question', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/ask',
      payload: { question: 'leave days, hotel reimbursement and barge-in' },
    });
    const sources = parseSse(res.body)[0]!.data as Array<{ documentId: string }>;
    expect(new Set(sources.map((s) => s.documentId)).size).toBeGreaterThanOrEqual(3);
  });

  it('says so when nothing matches', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/ask',
      payload: { question: 'leave', documentIds: ['00000000-0000-4000-8000-000000000000'] },
    });
    const events = parseSse(res.body);
    expect(events[0]!.data).toEqual([]);
    expect(JSON.stringify(events)).toContain("couldn't find");
  });
});

describe('keyword retrieval on multi-part questions', () => {
  it('matches any key word, not all of them', async () => {
    const res = await t.app.inject({
      method: 'POST',
      url: '/v1/search',
      payload: { query: 'How many leave days do I get and what is the hotel limit?' },
    });
    const results = res.json().results as Array<{ keywordRank: number | null }>;
    expect(results.filter((r) => r.keywordRank !== null).length).toBeGreaterThanOrEqual(2);
  });
});

describe('deleting and auth', () => {
  it('removes a document and its chunks from search', async () => {
    const res = await t.app.inject({ method: 'DELETE', url: `/v1/documents/${ids.product}` });
    expect(res.statusCode).toBe(204);
    const results = (await t.app.inject({ method: 'POST', url: '/v1/search', payload: { query: 'barge-in Expo' } })).json()
      .results as Array<{ documentId: string }>;
    expect(results.every((r) => r.documentId !== ids.product)).toBe(true);
  });

  it('requires the token when AUTH_TOKEN is set', async () => {
    const secured = await startTestApp({ AUTH_TOKEN: 's3cret' });
    try {
      expect((await secured.app.inject({ method: 'GET', url: '/v1/documents' })).statusCode).toBe(401);
      const ok = await secured.app.inject({
        method: 'GET',
        url: '/v1/documents',
        headers: { authorization: 'Bearer s3cret' },
      });
      expect(ok.statusCode).toBe(200);
      expect((await secured.app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    } finally {
      await secured.app.close();
      await secured.db.close();
    }
  });
});
