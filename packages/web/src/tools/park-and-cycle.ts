import { type ParkAndCycleLot, type ParkAndCycleReply, parseParkAndCycle } from '../park-and-cycle.ts';
import type { ToolFailure } from './caller.ts';
import { waitSeconds } from './rate-limit.ts';
import { createTtlCache, type TtlCache } from './ttl-cache.ts';

const TTL_MS = 60 * 60_000;
const FEED_URL = `https://services2.arcgis.com/WLyMuW006nKOfa5Z/arcgis/rest/services/NCC_Parking_Open_Portal/FeatureServer/0/query?${new URLSearchParams({
  where: "PARK_CYCLE='Y'",
  outFields: 'OBJECTID,NUMBER_,NAME_EN,NAME_FR,CAPACITY,SEASON,FEE',
  outSR: '4326',
  f: 'geojson',
})}`;

const defaultCache = createTtlCache<readonly ParkAndCycleLot[]>(1, TTL_MS);

const reply = (body: ParkAndCycleReply, status: number, headers: Record<string, string>) => Response.json(body, { status, headers });
const fail = (status: number, error: ToolFailure, headers: Record<string, string> = {}) => reply({ ok: false, error }, status, { 'cache-control': 'no-store', ...headers });

/** Answers with the NCC's Park and Cycle lots, which `fetchJson` reads at most once an hour while it succeeds. */
export async function handleParkAndCycle(
  request: Request,
  fetchJson: (url: string) => Promise<unknown>,
  { cache = defaultCache, now = Date.now }: { readonly cache?: TtlCache<readonly ParkAndCycleLot[]>; readonly now?: () => number } = {},
): Promise<Response> {
  const wait = waitSeconds(request);
  if (wait > 0) return fail(429, { code: 'RATE_LIMITED', message: `Retry in ${wait} s.` }, { 'retry-after': String(wait) });
  let lots = cache.get('lots', now());
  if (!lots) {
    try {
      lots = parseParkAndCycle(await fetchJson(FEED_URL));
      if (lots.length === 0) throw new Error('no usable lots');
    } catch (error) {
      console.error('NCC Park and Cycle lots failed', error);
      return fail(502, { code: 'UPSTREAM_UNAVAILABLE', message: 'The NCC parking data could not be read.' });
    }
    cache.set('lots', lots, now());
  }
  return reply({ ok: true, lots }, 200, { 'cache-control': 'public, max-age=300' });
}
