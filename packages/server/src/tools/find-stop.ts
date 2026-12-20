import * as z from 'zod/v4';
import { type Schedule, RouteRefSchema, type StopSummary } from '../schedule/schedule.ts';
import { isStopCode } from '../schedule/stop-code.ts';
import { WheelchairSchema } from '../schedule/wheelchair.ts';
import { requireSchedule } from './require-schedule.ts';

export const findStopInput = z.object({
  query: z
    .string()
    .trim()
    .min(1)
    .describe('A 4-digit stop code, or words from the stop or station name in any order, e.g. "Rideau Bank" or "Tunney\'s Pasture".'),
  limit: z.number().int().min(1).max(25).default(5).describe('Maximum number of stops to return.'),
});

export const findStopOutput = z.object({
  stops: z.array(
    z.object({
      stop_code: z.string(),
      name: z.string(),
      latitude: z.number(),
      longitude: z.number(),
      routes: z.array(RouteRefSchema),
      wheelchair_boarding: WheelchairSchema.describe(
        'Whether a wheelchair user can board, as OC Transpo publishes it. For a station, yes or no only when every platform agrees. unknown when it does not say.',
      ),
    }),
  ),
});

export type FindStopResult = z.infer<typeof findStopOutput>;

export const findStopDescription =
  'Find OC Transpo stops by 4-digit stop code or by name. Returns one entry per rider-facing stop code ' +
  '(a station with several platforms is one entry) with its name, coordinates, the routes scheduled to serve it and ' +
  'whether it takes a wheelchair. ' +
  'Name matching ignores case, accents and word order. Use this first to get the stop_code that commute_advice, ' +
  'next_departures, road_events and park_and_ride accept. Does not know about live vehicle positions or detours.';

/** The short form a stop name prints, such as ST-LAURENT or LAURIER W and LAURIER O. */
const SHORT_WORDS: Readonly<Record<string, string>> = {
  saint: 'st',
  sainte: 'ste',
  west: 'w',
  ouest: 'o',
  east: 'e',
  est: 'e',
  north: 'n',
  nord: 'n',
  south: 's',
  sud: 's',
};

/** Lowercase, accent-free words. Apostrophes are dropped so "Tunney's" and "tunneys" match. */
export function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0);
}

const stopWordsCache = new WeakMap<readonly StopSummary[], readonly string[][]>();

function wordsByStop(stops: readonly StopSummary[]): readonly string[][] {
  let cached = stopWordsCache.get(stops);
  if (!cached) {
    cached = stops.map((stop) => words(stop.name));
    stopWordsCache.set(stops, cached);
  }
  return cached;
}

type Match = { stop: StopSummary; exactWords: number };

function matchName(stop: StopSummary, nameWords: readonly string[], queryWords: readonly string[]): Match | null {
  let exactWords = 0;
  let matched = 0;
  for (const queryWord of queryWords) {
    // The short form counts as that printed token. It is not a prefix, or "west" would match every word that starts with w.
    const short = SHORT_WORDS[queryWord];
    if (queryWord === stop.code || nameWords.includes(queryWord) || (short !== undefined && nameWords.includes(short))) {
      exactWords++;
      matched++;
    } else if (nameWords.some((nameWord) => nameWord.startsWith(queryWord))) {
      matched++;
    } else if (queryWord !== 'station') {
      return null;
    }
  }
  return matched === 0 ? null : { stop, exactWords };
}

function present(stop: StopSummary) {
  return {
    stop_code: stop.code,
    name: stop.name,
    latitude: stop.location.lat,
    longitude: stop.location.lon,
    routes: [...stop.routes],
    wheelchair_boarding: stop.wheelchair,
  };
}

/** One entry per stop code. Platforms that share a code would otherwise repeat. */
function codesStarting(schedule: Schedule, prefix: string): StopSummary[] {
  const seen = new Set<string>();
  const matches: StopSummary[] = [];
  for (const stop of schedule.stops) {
    if (!stop.code.startsWith(prefix) || seen.has(stop.code)) continue;
    seen.add(stop.code);
    matches.push(stop);
  }
  return matches.sort((a, b) => a.code.localeCompare(b.code));
}

export function findStop(deps: { schedule: Schedule | null }, input: z.output<typeof findStopInput>): FindStopResult {
  const schedule = requireSchedule(deps.schedule);
  const query = input.query;
  if (/^\d{1,3}$/.test(query)) return { stops: codesStarting(schedule, query).slice(0, input.limit).map(present) };
  const byCode = isStopCode(query) ? schedule.stop(query) : undefined;
  const queryWords = words(query);
  const tokenized = wordsByStop(schedule.stops);
  const matches: Match[] = [];
  for (let i = 0; i < schedule.stops.length; i++) {
    const stop = schedule.stops[i]!;
    if (stop === byCode) continue;
    const match = matchName(stop, tokenized[i]!, queryWords);
    if (match) matches.push(match);
  }
  matches.sort((a, b) => b.exactWords - a.exactWords || a.stop.name.length - b.stop.name.length || a.stop.code.localeCompare(b.stop.code));
  const stops = [...(byCode ? [byCode] : []), ...matches.slice(0, input.limit).map((m) => m.stop)].slice(0, input.limit);
  return { stops: stops.map(present) };
}

export function findStopText(result: FindStopResult): string {
  if (result.stops.length === 0) return 'No stops matched.';
  return result.stops
    .map((stop) => {
      const routes = stop.routes.map((ref) => (ref.mode === 'o-train' ? `O-Train ${ref.route}` : ref.route)).join(', ');
      const wheelchair = stop.wheelchair_boarding === 'unknown' ? '' : ` (wheelchair boarding: ${stop.wheelchair_boarding})`;
      return `${stop.stop_code} ${stop.name}: ${routes || 'no scheduled boardings'}${wheelchair}`;
    })
    .join('\n');
}
