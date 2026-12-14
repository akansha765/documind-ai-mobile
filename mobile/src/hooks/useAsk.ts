import { useCallback, useReducer, useRef } from 'react';
import { api } from '../config';
import { askReducer, initialAskState } from '../lib/askReducer';

/** Runs a streamed question across the library (or selected documents). */
export function useAsk() {
  const [state, dispatch] = useReducer(askReducer, initialAskState);
  const controller = useRef<AbortController | null>(null);

  const ask = useCallback(async (question: string, documentIds?: string[]) => {
    const q = question.trim();
    if (!q) return;
    controller.current?.abort();
    const ac = new AbortController();
    controller.current = ac;
    dispatch({ type: 'start', question: q });
    try {
      await api.ask(q, (event) => {
        if (!ac.signal.aborted) dispatch({ type: 'event', event });
      }, { documentIds, signal: ac.signal });
    } catch (e) {
      if (!ac.signal.aborted) dispatch({ type: 'fail', message: e instanceof Error ? e.message : 'Request failed' });
    }
  }, []);

  const stop = useCallback(() => {
    controller.current?.abort();
    dispatch({ type: 'event', event: { type: 'done', cited: [], timings: { retrievalMs: 0, firstTokenMs: null, totalMs: 0 } } });
  }, []);

  const reset = useCallback(() => {
    controller.current?.abort();
    dispatch({ type: 'reset' });
  }, []);

  return { state, ask, stop, reset };
}
