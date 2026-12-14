import { extractText } from 'unpdf';

export interface PageText {
  /** 1-based page number, used for citations. */
  page: number;
  text: string;
}

export const SUPPORTED_TYPES: Record<string, 'pdf' | 'text'> = {
  'application/pdf': 'pdf',
  'text/plain': 'text',
  'text/markdown': 'text',
  'text/x-markdown': 'text',
};

/** Guesses a mime type from the file name when the client sends a generic one. */
export function resolveMimeType(filename: string, given?: string): string {
  if (given && SUPPORTED_TYPES[given]) return given;
  const ext = filename.toLowerCase().split('.').pop();
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'md' || ext === 'markdown') return 'text/markdown';
  if (ext === 'txt') return 'text/plain';
  return given ?? 'application/octet-stream';
}

export class UnsupportedFileError extends Error {}

/** Pulls plain text out of a file, page by page. */
export async function extractPages(data: Buffer, mimeType: string): Promise<PageText[]> {
  const kind = SUPPORTED_TYPES[mimeType];
  if (!kind) throw new UnsupportedFileError(`Unsupported file type: ${mimeType}. Upload PDF, TXT or Markdown.`);

  if (kind === 'text') {
    return [{ page: 1, text: normalize(data.toString('utf8')) }];
  }
  const { text } = await extractText(new Uint8Array(data), { mergePages: false });
  return text.map((t, i) => ({ page: i + 1, text: normalize(t) })).filter((p) => p.text.length > 0);
}

function normalize(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
