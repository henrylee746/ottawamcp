import { parseToolErrorText, type ReliabilityGridResult, reliabilityGridInput } from '@ottawamcp/server';
import type * as z from 'zod/v4';
import { type CacheOptions, cachedJson, fail, failWith, issueText } from './cached-json.ts';
import type { ToolFailure } from './caller.ts';
import { waitSeconds } from './rate-limit.ts';
import { createTtlCache } from './ttl-cache.ts';

export type ReliabilityGrid = (input: z.output<typeof reliabilityGridInput>) => Promise<ReliabilityGridResult>;
const defaultGridCache = createTtlCache<ReliabilityGridResult>();

export const gridCacheKey = ({ agency, route, stop_code }: z.output<typeof reliabilityGridInput>) =>
  JSON.stringify([agency ?? null, route, stop_code ?? null]);

/** The code and message of a ToolError thrown by a reliability helper, or INTERNAL for anything else. */
export function toolFailure(error: unknown): ToolFailure {
  const parsed = error instanceof Error && error.name === 'ToolError' && 'code' in error ? parseToolErrorText(`${String(error.code)}: ${error.message}`) : null;
  if (parsed) return parsed;
  console.error('ottawamcp reliability failed:', error);
  return { code: 'INTERNAL', message: 'The reliability history could not be read. See the server log.' };
}

/** Answers `?route=&stop_code=` with the reliability grid, or `{ error: { code, message } }`. */
export async function handleReliabilityGrid(
  request: Request,
  grid: ReliabilityGrid,
  options: CacheOptions<ReliabilityGridResult> = {},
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
  if (!parsed.success) return fail(400, { code: 'INVALID_INPUT', message: issueText(parsed.error) });
  try {
    return await cachedJson('reliability/grid', gridCacheKey(parsed.data), { ...options, cache: options.cache ?? defaultGridCache }, () => grid(parsed.data), (result) => Boolean(result.problem));
  } catch (error) {
    return failWith(toolFailure(error));
  }
}
