import type * as z from 'zod/v4';
import type { ToolFailure } from './caller.ts';
import { RELIABILITY_CACHE_CONTROL, type TtlCache } from './ttl-cache.ts';

export type CacheOptions<V> = {
  readonly cache?: TtlCache<V> | undefined;
  readonly now?: (() => number) | undefined;
  readonly log?: ((message: string) => void) | undefined;
  readonly slowMs?: number | undefined;
};

const DEFAULT_SLOW_MS = 50;
const STATUS: Partial<Record<ToolFailure['code'], number>> = { NO_DATABASE: 503, OUTDATED_DATABASE: 503, INTERNAL: 500 };

export const fail = (status: number, error: unknown, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { 'cache-control': 'no-store', ...headers } });

export const failWith = (error: ToolFailure) => fail(STATUS[error.code] ?? 400, error);

export const issueText = ({ issues }: z.ZodError) => issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');

/** Answers with the value kept under `key`, or with what `read` returns, which is kept unless `unreadable` says the history behind it could not be read. A `Response` from `read` is passed on. */
export async function cachedJson<V extends object>(
  name: string,
  key: string,
  { cache, now = Date.now, log = console.error, slowMs = DEFAULT_SLOW_MS }: CacheOptions<V> & { readonly cache: TtlCache<V> },
  read: () => Promise<V | Response>,
  unreadable: (value: V) => boolean,
): Promise<Response> {
  const ts = now();
  const cached = cache.get(key, ts);
  if (cached !== undefined) return Response.json(cached, { headers: { 'cache-control': RELIABILITY_CACHE_CONTROL } });
  const started = performance.now();
  const value = await read();
  const ms = Math.round(performance.now() - started);
  if (ms >= slowMs) log(`ottawamcp ${name} ${key} took ${ms} ms`);
  if (value instanceof Response) return value;
  if (unreadable(value)) return Response.json(value, { headers: { 'cache-control': 'no-store' } });
  cache.set(key, value, ts);
  return Response.json(value, { headers: { 'cache-control': RELIABILITY_CACHE_CONTROL } });
}
