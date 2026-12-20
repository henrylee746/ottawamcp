import { parseToolErrorText, type ReliabilityGridResult, reliabilityGridInput } from '@ottawamcp/server';
import type * as z from 'zod/v4';
import type { ToolFailure } from './caller.ts';
import { waitSeconds } from './rate-limit.ts';
import { createTtlCache, RELIABILITY_CACHE_CONTROL, type TtlCache } from './ttl-cache.ts';

export type ReliabilityGrid = (input: z.output<typeof reliabilityGridInput>) => Promise<ReliabilityGridResult>;
export type GridCacheOptions = {
  readonly cache?: TtlCache<ReliabilityGridResult> | undefined;
  readonly now?: (() => number) | undefined;
  readonly log?: ((message: string) => void) | undefined;
  readonly slowMs?: number | undefined;
};

const defaultGridCache = createTtlCache<ReliabilityGridResult>();
const DEFAULT_SLOW_MS = 50;

export const gridCacheKey = ({ agency, route, stop_code }: z.output<typeof reliabilityGridInput>) =>
  JSON.stringify([agency ?? null, route, stop_code ?? null]);

/** The code and message of a ToolError thrown by a reliability helper, or INTERNAL for anything else. */
export function toolFailure(error: unknown): ToolFailure {
  const parsed = error instanceof Error && error.name === 'ToolError' && 'code' in error ? parseToolErrorText(`${String(error.code)}: ${error.message}`) : null;
  if (parsed) return parsed;
  console.error('ottawamcp reliability failed:', error);
  return { code: 'INTERNAL', message: 'The reliability history could not be read. See the server log.' };
}

const STATUS: Partial<Record<ToolFailure['code'], number>> = { NO_DATABASE: 503, OUTDATED_DATABASE: 503, INTERNAL: 500 };

const fail = (status: number, error: ToolFailure, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { 'cache-control': 'no-store', ...headers } });

/** Answers `?route=&stop_code=` with the reliability grid, or `{ error: { code, message } }`. */
export async function handleReliabilityGrid(
  request: Request,
  grid: ReliabilityGrid,
  { cache = defaultGridCache, now = Date.now, log = console.error, slowMs = DEFAULT_SLOW_MS }: GridCacheOptions = {},
): Promise<Response> {
  const wait = waitSeconds(request);
  if (wait > 0) return fail(429, { code: 'RATE_LIMITED', message: `Retry in ${wait} s.` }, { 'retry-after': String(wait) });
  const url = new URL(request.url);
  const agency = url.searchParams.get('agency');
  const stopCode = url.searchParams.get('stop_code');
  const parsed = reliabilityGridInput.safeParse({
    ...(agency ? { agency } : {}),
    route: url.searchParams.get('route') ?? '',
    ...(stopCode ? { stop_code: stopCode } : {}),
  });
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    return fail(400, { code: 'INVALID_INPUT', message });
  }
  const key = gridCacheKey(parsed.data);
  const ts = now();
  const cached = cache.get(key, ts);
  if (cached !== undefined) {
    return Response.json(cached, { headers: { 'cache-control': RELIABILITY_CACHE_CONTROL } });
  }
  try {
    const started = performance.now();
    const result = await grid(parsed.data);
    const ms = Math.round(performance.now() - started);
    if (ms >= slowMs) log(`ottawamcp reliability/grid ${key} took ${ms} ms`);
    if (result.problem) {
      return Response.json(result, { headers: { 'cache-control': 'no-store' } });
    }
    cache.set(key, result, ts);
    return Response.json(result, { headers: { 'cache-control': RELIABILITY_CACHE_CONTROL } });
  } catch (error) {
    const failure = toolFailure(error);
    return fail(STATUS[failure.code] ?? 400, failure);
  }
}
