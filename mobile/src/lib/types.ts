/** Mirrors the DocuMind server API (see docs/API.md). */

export type DocumentStatus = 'processing' | 'ready' | 'failed';

export interface DocumentRecord {
  id: string;
  title: string;
  filename: string;
  mimeType: string;
  byteSize: number;
  pages: number;
  chunkCount: number;
  status: DocumentStatus;
  error: string | null;
  createdAt: string;
}

export interface Source {
  n: number;
  documentId: string;
  documentTitle: string;
  page: number;
  snippet: string;
  score: number;
  matchedBy: ('semantic' | 'keyword')[];
}

export interface AskTimings {
  retrievalMs: number;
  firstTokenMs: number | null;
  totalMs: number;
}

export type AskEvent =
  | { type: 'sources'; sources: Source[] }
  | { type: 'delta'; text: string }
  | { type: 'done'; cited: number[]; timings: AskTimings }
  | { type: 'error'; message: string };

export interface PickedFile {
  uri: string;
  name: string;
  mimeType?: string;
  /** Present on web, where the picker returns a real File. */
  file?: Blob;
}
