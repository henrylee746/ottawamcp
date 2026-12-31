import { HISTORY_UNREADABLE, reliabilityInput } from '@ottawamcp/server';
import type * as z from 'zod/v4';
import { type CacheOptions, cachedJson, fail, failWith, issueText } from './cached-json.ts';
import type { ToolAnswer, ToolReply } from './caller.ts';
import { waitSeconds } from './rate-limit.ts';
import { createTtlCache } from './ttl-cache.ts';

export type ReliabilityInput = z.output<typeof reliabilityInput>;
export type ReliabilityCaller = (input: ReliabilityInput) => Promise<ToolReply<'reliability'>>;

const defaultCache = createTtlCache<ToolAnswer<'reliability'>>();

const cacheKey = ({ agency, route, stop_code, hour, time, day_type, language }: ReliabilityInput) =>
  JSON.stringify([agency ?? null, route, stop_code ?? null, hour ?? null, time ?? null, day_type ?? null, language]);

/** Answers `?route=&stop_code=&hour=&time=&day_type=&language=` with cached reliability JSON, or `{ error }`. */
export async function handleReliability(
  request: Request,
  callReliability: ReliabilityCaller,
  options: CacheOptions<ToolAnswer<'reliability'>> = {},
): Promise<Response> {
  const wait = waitSeconds(request);
  if (wait > 0) return fail(429, `Retry in ${wait} s.`, { 'retry-after': String(wait) });
  const url = new URL(request.url);
  const given = (name: string) => (url.searchParams.get(name) ? { [name]: url.searchParams.get(name) } : {});
  const rawHour = url.searchParams.get('hour');
  const hour = rawHour?.trim();
  const hourArg = !rawHour ? {} : { hour: hour === '' ? Number.NaN : Number(hour) };
  const parsed = reliabilityInput.safeParse({
    ...given('agency'),
    route: url.searchParams.get('route') ?? '',
    ...given('stop_code'),
    ...hourArg,
    ...given('time'),
    ...given('day_type'),
    ...given('language'),
  });
  if (!parsed.success) return fail(400, issueText(parsed.error));
  return cachedJson(
    'reliability',
    cacheKey(parsed.data),
    { ...options, cache: options.cache ?? defaultCache },
    async () => {
      const reply = await callReliability(parsed.data);
      return reply.ok ? reply.answer : failWith(reply.error);
    },
    (answer) => answer.status === 'insufficient_data' && HISTORY_UNREADABLE.includes(answer.reason ?? ''),
  );
}
