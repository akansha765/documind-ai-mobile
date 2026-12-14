import { describe, expect, it } from 'vitest';
import { SseParser } from '../src/lib/sse';

describe('SseParser', () => {
  it('parses complete messages', () => {
    const p = new SseParser();
    expect(p.feed('event: delta\ndata: {"text":"Hi"}\n\nevent: done\ndata: {}\n\n')).toEqual([
      { event: 'delta', data: '{"text":"Hi"}' },
      { event: 'done', data: '{}' },
    ]);
  });

  it('buffers messages split across network chunks, even mid-line', () => {
    const p = new SseParser();
    expect(p.feed('event: del')).toEqual([]);
    expect(p.feed('ta\ndata: {"te')).toEqual([]);
    expect(p.feed('xt":"ok"}\n')).toEqual([]);
    expect(p.feed('\n')).toEqual([{ event: 'delta', data: '{"text":"ok"}' }]);
  });

  it('handles CRLF, comments, multi-line data and default event names', () => {
    const p = new SseParser();
    expect(p.feed(': keep-alive\r\ndata: line1\r\ndata: line2\r\n\r\n')).toEqual([{ event: 'message', data: 'line1\nline2' }]);
  });

  it('flushes a final message without a trailing blank line', () => {
    const p = new SseParser();
    expect(p.feed('event: done\ndata: {"cited":[1]}')).toEqual([]);
    expect(p.flush()).toEqual([{ event: 'done', data: '{"cited":[1]}' }]);
  });
});
