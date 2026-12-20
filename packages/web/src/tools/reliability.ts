import { reliabilityInput } from '@ottawamcp/server';
import type * as z from 'zod/v4';
import type { ToolAnswer, ToolFailure, ToolReply } from './caller.ts';
import { waitSeconds } from './rate-limit.ts';
import { createTtlCache, RELIABILITY_CACHE_CONTROL, type TtlCache } from './ttl-cache.ts';

export type ReliabilityInput = z.output<typeof reliabilityInput>;
export type ReliabilityCaller = (input: ReliabilityInput) => Promise<ToolReply<'reliability'>>;

export type ReliabilityCacheOptions = {
  readonly cache?: TtlCache<ToolAnswer<'reliability'>> | undefined;
  readonly now?: (() => number) | undefined;
  readonly log?: ((message: string) => void) | undefined;
  readonly slowMs?: number | undefined;
};

const defaultCache = createTtlCache<ToolAnswer<'reliability'>>();
const DEFAULT_SLOW_MS = 50;

const cacheKey = ({ agency, route, stop_code, hour, time, day_type }: ReliabilityInput) =>
  JSON.stringify([agency ?? null, route, stop_code ?? null, hour ?? null, time ?? null, day_type ?? null]);

const STATUS: Partial<Record<ToolFailure['code'], number>> = { NO_DATABASE: 503, OUTDATED_DATABASE: 503, INTERNAL: 500 };
const HISTORY_UNREADABLE = 'The recorded history could not be read.';

const fail = (status: number, error: unknown, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { 'cache-control': 'no-store', ...headers } });

/** Answers `?route=&stop_code=&hour=&time=&day_type=` with cached reliability JSON, or `{ error }`. */
export async function handleReliability(
  request: Request,
  callReliability: ReliabilityCaller,
  { cache = defaultCache, now = Date.now, log = console.error, slowMs = DEFAULT_SLOW_MS }: ReliabilityCacheOptions = {},
): Promise<Response> {
  const wait = waitSeconds(request);
  if (wait > 0) return fail(429, `Retry in ${wait} s.`, { 'retry-after': String(wait) });
  const url = new URL(request.url);
  const rawHour = url.searchParams.get('hour');
  const hour = rawHour === null ? null : rawHour.trim();
  const hourArg =
    hour === null
      ? {}
      : hour === ''
        ? rawHour === ''
          ? {}
          : { hour: Number.NaN }
        : { hour: Number(hour) };
  const parsed = reliabilityInput.safeParse({
    ...(url.searchParams.get('agency') ? { agency: url.searchParams.get('agency') } : {}),
    route: url.searchParams.get('route') ?? '',
    ...(url.searchParams.get('stop_code') ? { stop_code: url.searchParams.get('stop_code') } : {}),
    ...hourArg,
    ...(url.searchParams.get('time') ? { time: url.searchParams.get('time') } : {}),
    ...(url.searchParams.get('day_type') ? { day_type: url.searchParams.get('day_type') } : {}),
  });
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    return fail(400, message);
  }
  const key = cacheKey(parsed.data);
  const ts = now();
  const cached = cache.get(key, ts);
  if (cached !== undefined) {
    return Response.json(cached, { headers: { 'cache-control': RELIABILITY_CACHE_CONTROL } });
  }
  const started = performance.now();
  const reply = await callReliability(parsed.data);
  const ms = Math.round(performance.now() - started);
  if (ms >= slowMs) log(`ottawamcp reliability ${key} took ${ms} ms`);
  if (!reply.ok) return fail(STATUS[reply.error.code] ?? 400, reply.error);
  if (reply.answer.status === 'insufficient_data' && reply.answer.reason === HISTORY_UNREADABLE) {
    return Response.json(reply.answer, { headers: { 'cache-control': 'no-store' } });
  }
  cache.set(key, reply.answer, ts);
  return Response.json(reply.answer, { headers: { 'cache-control': RELIABILITY_CACHE_CONTROL } });
}
