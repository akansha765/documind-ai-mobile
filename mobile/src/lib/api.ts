import { SseParser } from './sse';
import type { AskEvent, DocumentRecord, PickedFile, Source } from './types';

/** Minimal fetch shape, so tests can pass a fake and the app can pass expo/fetch for streaming. */
export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: unknown; signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
  body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null;
}>;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface ClientOptions {
  baseUrl: string;
  token?: string;
  fetch: FetchLike;
  /** Fetch that supports streamed response bodies (expo/fetch on native). Defaults to `fetch`. */
  streamingFetch?: FetchLike;
}

export class DocuMindClient {
  private readonly base: string;

  constructor(private readonly opts: ClientOptions) {
    this.base = opts.baseUrl.replace(/\/+$/, '');
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return this.opts.token ? { authorization: `Bearer ${this.opts.token}`, ...extra } : extra;
  }

  private async request<T>(path: string, init: Parameters<FetchLike>[1] = {}): Promise<T> {
    const res = await this.opts.fetch(`${this.base}${path}`, { ...init, headers: this.headers(init.headers) });
    if (!res.ok) throw new ApiError(res.status, await errorMessage(res));
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  async listDocuments(): Promise<DocumentRecord[]> {
    return (await this.request<{ documents: DocumentRecord[] }>('/v1/documents')).documents;
  }

  getDocument(id: string): Promise<DocumentRecord> {
    return this.request(`/v1/documents/${id}`);
  }

  deleteDocument(id: string): Promise<void> {
    return this.request(`/v1/documents/${id}`, { method: 'DELETE' });
  }

  /** Uploads a picked file. Ingestion continues on the server; poll the returned document. */
  uploadDocument(file: PickedFile, title?: string): Promise<DocumentRecord> {
    const form = new FormData();
    if (title) form.append('title', title);
    if (file.file) {
      form.append('file', file.file, file.name);
    } else {
      // React Native's FormData streams the file from its URI.
      form.append('file', { uri: file.uri, name: file.name, type: file.mimeType ?? 'application/octet-stream' } as unknown as Blob);
    }
    return this.request('/v1/documents', { method: 'POST', body: form });
  }

  search(query: string, documentIds?: string[]): Promise<{ results: Source[] }> {
    return this.request('/v1/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, documentIds }),
    });
  }

  /** Asks a question across the library and streams the answer as events. */
  async ask(question: string, onEvent: (e: AskEvent) => void, opts: { documentIds?: string[]; signal?: AbortSignal } = {}) {
    const doFetch = this.opts.streamingFetch ?? this.opts.fetch;
    const res = await doFetch(`${this.base}/v1/ask`, {
      method: 'POST',
      headers: this.headers({ 'content-type': 'application/json', accept: 'text/event-stream' }),
      body: JSON.stringify({ question, documentIds: opts.documentIds?.length ? opts.documentIds : undefined }),
      signal: opts.signal,
    });
    if (!res.ok) throw new ApiError(res.status, await errorMessage(res));

    const parser = new SseParser();
    const handle = (raw: string) => {
      for (const msg of parser.feed(raw)) dispatch(msg.event, msg.data, onEvent);
    };

    const reader = res.body?.getReader();
    if (!reader) {
      // No streaming support: still works, just all at once.
      handle(await res.text());
    } else {
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) handle(decoder.decode(value, { stream: true }));
      }
      handle(decoder.decode());
    }
    for (const msg of parser.flush()) dispatch(msg.event, msg.data, onEvent);
  }
}

function dispatch(event: string, data: string, onEvent: (e: AskEvent) => void) {
  const payload = JSON.parse(data) as Record<string, unknown>;
  switch (event) {
    case 'sources':
      return onEvent({ type: 'sources', sources: payload as unknown as Source[] });
    case 'delta':
      return onEvent({ type: 'delta', text: String(payload.text ?? '') });
    case 'done':
      return onEvent({ type: 'done', cited: (payload.cited as number[]) ?? [], timings: payload.timings as never });
    case 'error':
      return onEvent({ type: 'error', message: String(payload.message ?? 'Something went wrong') });
  }
}

async function errorMessage(res: { status: number; text(): Promise<string> }): Promise<string> {
  const body = await res.text().catch(() => '');
  try {
    return (JSON.parse(body) as { message?: string }).message ?? `Request failed (${res.status})`;
  } catch {
    return body || `Request failed (${res.status})`;
  }
}
