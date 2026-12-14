import { describe, expect, it } from 'vitest';
import { askReducer, documentsInSources, formatBytes, initialAskState, splitCitations, type AskAction } from '../src/lib/askReducer';
import type { Source } from '../src/lib/types';

const src = (n: number, documentId: string, title: string): Source => ({
  n,
  documentId,
  documentTitle: title,
  page: 1,
  snippet: '',
  score: 0,
  matchedBy: ['semantic'],
});

const run = (actions: AskAction[]) => actions.reduce(askReducer, initialAskState);

describe('askReducer', () => {
  it('moves through searching -> answering -> done', () => {
    let s = run([{ type: 'start', question: 'Leave?' }]);
    expect(s.status).toBe('searching');
    s = askReducer(s, { type: 'event', event: { type: 'sources', sources: [src(1, 'd1', 'Handbook')] } });
    expect(s.status).toBe('answering');
    s = askReducer(s, { type: 'event', event: { type: 'delta', text: 'Leave is ' } });
    s = askReducer(s, { type: 'event', event: { type: 'delta', text: '24 days [1].' } });
    expect(s.answer).toBe('Leave is 24 days [1].');
    s = askReducer(s, { type: 'event', event: { type: 'done', cited: [1], timings: { retrievalMs: 5, firstTokenMs: 20, totalMs: 60 } } });
    expect(s).toMatchObject({ status: 'done', cited: [1], question: 'Leave?' });
  });

  it('a new question clears the previous answer', () => {
    const s = run([
      { type: 'start', question: 'one' },
      { type: 'event', event: { type: 'delta', text: 'old' } },
      { type: 'start', question: 'two' },
    ]);
    expect(s).toMatchObject({ question: 'two', answer: '', sources: [] });
  });

  it('records errors from the stream and from the request', () => {
    expect(run([{ type: 'start', question: 'q' }, { type: 'event', event: { type: 'error', message: 'model down' } }])).toMatchObject({
      status: 'error',
      error: 'model down',
    });
    expect(run([{ type: 'start', question: 'q' }, { type: 'fail', message: 'offline' }]).error).toBe('offline');
  });
});

describe('helpers', () => {
  it('splits citations into chips', () => {
    expect(splitCitations('Leave is 24 days [1][2]. Ask HR [3]')).toEqual([
      { kind: 'text', text: 'Leave is 24 days ' },
      { kind: 'cite', n: 1 },
      { kind: 'cite', n: 2 },
      { kind: 'text', text: '. Ask HR ' },
      { kind: 'cite', n: 3 },
    ]);
    expect(splitCitations('no citations')).toEqual([{ kind: 'text', text: 'no citations' }]);
  });

  it('groups sources by document', () => {
    expect(documentsInSources([src(1, 'a', 'A'), src(2, 'b', 'B'), src(3, 'a', 'A')])).toEqual([
      { documentId: 'a', title: 'A', count: 2 },
      { documentId: 'b', title: 'B', count: 1 },
    ]);
  });

  it('formats file sizes', () => {
    expect(formatBytes(900)).toBe('900 B');
    expect(formatBytes(20_480)).toBe('20 KB');
    expect(formatBytes(3_500_000)).toBe('3.3 MB');
  });
});
