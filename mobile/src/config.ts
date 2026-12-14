import { fetch as expoFetch } from 'expo/fetch';
import { DocuMindClient, type FetchLike } from './lib/api';

/**
 * Point the app at your server in mobile/.env (see .env.example):
 *   EXPO_PUBLIC_DOCUMIND_URL=http://192.168.1.20:8788
 * On a physical phone use your computer's LAN IP, not localhost.
 */
export const SERVER_URL = process.env.EXPO_PUBLIC_DOCUMIND_URL ?? 'http://localhost:8788';
export const SERVER_TOKEN = process.env.EXPO_PUBLIC_DOCUMIND_TOKEN || undefined;

export const api = new DocuMindClient({
  baseUrl: SERVER_URL,
  token: SERVER_TOKEN,
  // Wrapped rather than passed directly: browsers throw "Illegal invocation" when
  // fetch is called with a different `this`.
  fetch: ((url: string, init?: Parameters<FetchLike>[1]) => globalThis.fetch(url, init as RequestInit)) as unknown as FetchLike,
  // expo/fetch exposes the response body as a stream on iOS and Android, which the
  // built-in fetch does not, so answers can render token by token.
  streamingFetch: ((url: string, init?: Parameters<FetchLike>[1]) => expoFetch(url, init as never)) as unknown as FetchLike,
});
