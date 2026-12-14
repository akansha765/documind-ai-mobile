import { describe, expect, it } from 'vitest';
import { ApiError, DocuMindClient, type FetchLike } from '../src/lib/api';
import type { AskEvent } from '../src/lib/types';

type Call = { url: string; init?: Parameters<FetchLike>[1] };

function jsonResponse(status: number, body: unknown) {
  return { ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body), body: null };
}

/** A response whose body arrives in the given chunks, like a real stream. */
function streamResponse(chunks: string[]) {
  const enc = new TextEncoder();
  let i = 0;
  return {
    ok: true,
    status: 200,
    json: async () => ({}),
    text: async () => chunks.join(''),
    body: {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: enc.encode(chunks[i++]) } : { done: true }),
      }),
    },
  };
}

function client(handler: (call: Call) => ReturnType<FetchLike>, token?: string) {
  const calls: Call[] = [];
  const fetch: FetchLike = (url, init) => {
    calls.push({ url, init });
    return handler({ url, init });
  };
  return { api: new DocuMindClient({ baseUrl: 'http://srv:8788/', token, fetch }), calls };
}

describe('DocuMindClient', () => {
  it('lists documents and sends the bearer token', async () => {
    const { api, calls } = client(async () => jsonResponse(200, { documents: [{ id: 'd1', title: 'Handbook' }] }), 'tok');
    const docs = await api.listDocuments();
    expect(docs[0]!.title).toBe('Handbook');
    expect(calls[0]!.url).toBe('http://srv:8788/v1/documents');
    expect(calls[0]!.init?.headers).toMatchObject({ authorization: 'Bearer tok' });
  });

  it('turns error responses into ApiError with the server message', async () => {
    const { api } = client(async () => jsonResponse(415, { error: 'unsupported_type', message: 'Upload a PDF' }));
    await expect(api.listDocuments()).rejects.toEqual(new ApiError(415, 'Upload a PDF'));
  });

  it('handles 204 on delete', async () => {
    const { api, calls } = client(async () => ({ ...jsonResponse(204, null), json: async () => { throw new Error('no body'); } }));
    await expect(api.deleteDocument('d1')).resolves.toBeUndefined();
    expect(calls[0]!.init?.method).toBe('DELETE');
  });

  it('streams an answer: sources, deltas split across chunks, then done', async () => {
    const { api, calls } = client(async () =>
      streamResponse([
        'event: sources\ndata: [{"n":1,"documentId":"d1","documentTitle":"Handbook","page":2,"snippet":"x","score":0.1,"matchedBy":["semantic"]}]\n\n',
        'event: delta\ndata: {"text":"Leave is "}\n\nevent: del',
        'ta\ndata: {"text":"24 days [1]."}\n\n',
        'event: done\ndata: {"cited":[1],"timings":{"retrievalMs":12,"firstTokenMs":40,"totalMs":90}}\n\n',
      ]),
    );
    const events: AskEvent[] = [];
    await api.ask('leave?', (e) => events.push(e), { documentIds: ['d1'] });

    expect(events.map((e) => e.type)).toEqual(['sources', 'delta', 'delta', 'done']);
    expect(events.filter((e) => e.type === 'delta').map((e) => (e as { text: string }).text).join('')).toBe('Leave is 24 days [1].');
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ question: 'leave?', documentIds: ['d1'] });
  });

  it('omits an empty document filter so the whole library is searched', async () => {
    const { api, calls } = client(async () => streamResponse(['event: done\ndata: {"cited":[],"timings":{}}\n\n']));
    await api.ask('anything', () => undefined, { documentIds: [] });
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ question: 'anything' });
  });

  it('falls back to reading the whole body when streaming is unavailable', async () => {
    const { api } = client(async () => ({
      ...jsonResponse(200, null),
      text: async () => 'event: delta\ndata: {"text":"ok"}\n\nevent: error\ndata: {"message":"model down"}\n\n',
    }));
    const events: AskEvent[] = [];
    await api.ask('q', (e) => events.push(e));
    expect(events).toEqual([
      { type: 'delta', text: 'ok' },
      { type: 'error', message: 'model down' },
    ]);
  });
});
