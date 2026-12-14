import type { AskEvent, AskTimings, Source } from './types';

export type AskStatus = 'idle' | 'searching' | 'answering' | 'done' | 'error';

export interface AskState {
  question: string;
  status: AskStatus;
  sources: Source[];
  answer: string;
  cited: number[];
  timings?: AskTimings;
  error?: string;
}

export type AskAction = { type: 'start'; question: string } | { type: 'event'; event: AskEvent } | { type: 'fail'; message: string } | { type: 'reset' };

export const initialAskState: AskState = { question: '', status: 'idle', sources: [], answer: '', cited: [] };

export function askReducer(state: AskState, action: AskAction): AskState {
  switch (action.type) {
    case 'start':
      return { ...initialAskState, question: action.question, status: 'searching' };
    case 'fail':
      return { ...state, status: 'error', error: action.message };
    case 'reset':
      return initialAskState;
    case 'event': {
      const e = action.event;
      switch (e.type) {
        case 'sources':
          return { ...state, sources: e.sources, status: 'answering' };
        case 'delta':
          return { ...state, answer: state.answer + e.text, status: 'answering' };
        case 'done':
          return { ...state, status: 'done', cited: e.cited, timings: e.timings };
        case 'error':
          return { ...state, status: 'error', error: e.message };
      }
    }
  }
  return state;
}

export type AnswerSegment = { kind: 'text'; text: string } | { kind: 'cite'; n: number };

/** Splits "Leave is 24 days [1][2]." into text and citation segments for rendering chips. */
export function splitCitations(answer: string): AnswerSegment[] {
  const out: AnswerSegment[] = [];
  const re = /\[(\d+)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(answer)) !== null) {
    if (m.index > last) out.push({ kind: 'text', text: answer.slice(last, m.index) });
    out.push({ kind: 'cite', n: Number(m[1]) });
    last = m.index + m[0].length;
  }
  if (last < answer.length) out.push({ kind: 'text', text: answer.slice(last) });
  return out;
}

/** Documents that contributed sources, in first-seen order, with how many passages each. */
export function documentsInSources(sources: Source[]): { documentId: string; title: string; count: number }[] {
  const map = new Map<string, { documentId: string; title: string; count: number }>();
  for (const s of sources) {
    const entry = map.get(s.documentId) ?? { documentId: s.documentId, title: s.documentTitle, count: 0 };
    entry.count++;
    map.set(s.documentId, entry);
  }
  return [...map.values()];
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
