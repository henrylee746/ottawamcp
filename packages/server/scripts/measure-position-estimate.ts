/**
 * Measures how far a guessed bus position is from the truth, to decide whether to animate buses (issue #221).
 *
 *   node --import temporal-polyfill/global scripts/measure-position-estimate.ts
 *   node --import temporal-polyfill/global scripts/measure-position-estimate.ts --minutes 30
 *
 * A new position report says where a bus was at some earlier moment. For that moment, this script works out what
 * each method in `position-estimate.ts` would have drawn, using only what had been fetched by then.
 *
 * Needs a built timetable and OC_TRANSPO_API_KEY, or STO_PUBLIC_KEY and STO_PRIVATE_KEY, or both. Ctrl+C stops
 * early and still prints the results. It shares each key's rate limit with any server using the same key.
 */
import { parseArgs } from 'node:util';
import { ocTranspoApiKey, stoApiKeys } from '../src/live/api-key.ts';
import { type BusNotices, busNotices, busServiceDate } from '../src/live/bus-notice.ts';
import { placeReport } from '../src/live/bus-track.ts';
import { createLiveFeed, MAX_AGE_SECONDS, type LiveFeed } from '../src/live/live-feed.ts';
import { type Fix, metresAt, scheduledCalls, timeline } from '../src/live/position-estimate.ts';
import { createStoLiveFeed } from '../src/live/sto-feed.ts';
import type { LiveTrips } from '../src/live/trip-updates.ts';
import type { LiveBus } from '../src/live/vehicles.ts';
import { shapeSegmentStarts } from '../src/reliability/validate.ts';
import { gtfsDbPath } from '../src/schedule/db-path.ts';
import { openSchedule } from '../src/schedule/schedule.ts';
import { type Case, estimates, summarize } from './position-estimate.ts';

/** With the feeds' own caches, this asks STO about 45 times per 10 minutes, of its 120. */
const POLL_MS = 20_000;
/** Enough past readings to reach back further than any report's delay. */
const KEPT_TRIP_FEEDS = 12;

const { values } = parseArgs({ options: { minutes: { type: 'string', default: '20' } } });
const minutes = Number(values.minutes);
if (!(minutes > 0)) {
  console.error('Use --minutes with a positive number.');
  process.exit(1);
}

const dbPath = gtfsDbPath();
const schedule = openSchedule(dbPath);
if (!schedule) {
  console.error(`No timetable at ${dbPath}. Build it with bun run build:gtfs.`);
  process.exit(1);
}

type Seen = Fix & { readonly fetchedAt: number };
type TripFeed = { readonly fetchedAt: number; readonly feed: LiveTrips };
type Agency = {
  readonly name: string;
  readonly live: LiveFeed;
  readonly tripFeeds: TripFeed[];
  /** When each bus on each run of a trip was last seen, placed on its route or not. */
  readonly lastSeen: Map<string, number>;
  /** Placed reports of each bus on each run of a trip, oldest first. */
  readonly fixes: Map<string, Seen[]>;
  readonly cases: Case[];
  /** Seconds from when each bus was somewhere to when its report was first fetched. */
  readonly delays: number[];
  /** Like the server, `notPlaced` is off the route or too far along it from where the bus was expected. */
  readonly skipped: { notInTimetable: number; hasNotice: number; notPlaced: number; noEarlierReport: number; noPrediction: number };
};

const agency = (name: string, live: LiveFeed): Agency => ({
  name,
  live,
  tripFeeds: [],
  lastSeen: new Map(),
  fixes: new Map(),
  cases: [],
  delays: [],
  skipped: { notInTimetable: 0, hasNotice: 0, notPlaced: 0, noEarlierReport: 0, noPrediction: 0 },
});

const ocKey = ocTranspoApiKey();
const stoKeys = stoApiKeys();
const agencies = [
  ...(ocKey ? [agency('oc-transpo', createLiveFeed(ocKey))] : []),
  ...(stoKeys ? [agency('sto', createStoLiveFeed(stoKeys))] : []),
];
if (agencies.length === 0) {
  console.error('No API key is set. See docs/setup.md for OC_TRANSPO_API_KEY and the STO keys.');
  process.exit(1);
}

const loaded = new Map<string, ReturnType<typeof load>>();
function load(tripId: string) {
  const times = schedule!.tripTimes(tripId);
  const shape = schedule!.tripShape(tripId);
  if (!times || !shape || times.mode !== 'bus') return null;
  return { times, shape, starts: shapeSegmentStarts(shape.points), stops: [...shape.stopMetres.values()] };
}

function record(of: Agency, bus: LiveBus, notices: BusNotices, fetchedAt: number): void {
  let trip = loaded.get(bus.trip.id);
  if (trip === undefined) loaded.set(bus.trip.id, (trip = load(bus.trip.id)));
  const date = busServiceDate(schedule!, bus);
  const key = `${date}:${bus.trip.id}:${bus.number}`;
  if (bus.seenAt <= (of.lastSeen.get(key) ?? 0)) return;
  of.lastSeen.set(key, bus.seenAt);
  if (!trip) return void (of.skipped.notInTimetable += 1);
  if (notices.forBus(bus)) return void (of.skipped.hasNotice += 1);

  const { times, shape } = trip;
  const expectedFrom = (feed: LiveTrips | undefined) => {
    const update = feed?.byDate.get(date)?.get(bus.trip.id) ?? feed?.byDate.get(0)?.get(bus.trip.id);
    if (!feed || update?.kind !== 'running') return null;
    return timeline(scheduledCalls(times, date, schedule!.timezone), update, update.feedAt ?? feed.at, shape.stopMetres);
  };
  const expected = expectedFrom(of.tripFeeds.at(-1)?.feed);
  if (!expected) return void (of.skipped.noPrediction += 1);
  const metres = placeReport(shape.points, trip.starts, bus.location, metresAt(expected, bus.seenAt));
  if (metres === null) return void (of.skipped.notPlaced += 1);
  const fixes = of.fixes.get(key) ?? [];
  of.fixes.set(key, [...fixes, { seenAt: bus.seenAt, metres, fetchedAt }]);
  of.delays.push(fetchedAt - bus.seenAt);

  // What had been fetched at the moment this report describes.
  const before = fixes.findLast((fix) => fix.fetchedAt <= bus.seenAt);
  if (!before || bus.seenAt - before.seenAt > MAX_AGE_SECONDS) return void (of.skipped.noEarlierReport += 1);
  const known = of.tripFeeds.findLast(({ fetchedAt: at, feed }) => at <= bus.seenAt && feed.at <= bus.seenAt);
  const points = expectedFrom(known?.feed);
  if (!points) return void (of.skipped.noPrediction += 1);
  of.cases.push({ truth: metres, shown: estimates(points, before, bus.seenAt), stops: trip.stops, age: bus.seenAt - before.seenAt });
}

const problems = new Map<string, string>();
async function poll(of: Agency): Promise<void> {
  const [trips, buses] = await Promise.all([of.live.trips(), of.live.buses()]);
  const fetchedAt = Date.now() / 1000;
  for (const reading of [trips, buses]) {
    if (reading.status === 'unavailable' && problems.get(of.name) !== reading.reason) {
      problems.set(of.name, reading.reason);
      console.error(reading.reason);
    }
  }
  if (trips.status === 'checked' && trips.feed !== of.tripFeeds.at(-1)?.feed) {
    of.tripFeeds.push({ fetchedAt, feed: trips.feed });
    if (of.tripFeeds.length > KEPT_TRIP_FEEDS) of.tripFeeds.shift();
  }
  if (buses.status !== 'checked') return;
  const notices = busNotices(schedule!, buses);
  for (const bus of buses.feed.buses) record(of, bus, notices, fetchedAt);
}

const startedAt = new Date();
const deadline = Date.now() + minutes * 60_000;
let stopped = false;
let wake = () => {};
process.once('SIGINT', () => {
  stopped = true;
  wake();
});

console.error(`Watching ${agencies.map(({ name }) => name).join(' and ')} for ${minutes} minutes. The first few give no results.`);
let reportedAt = Date.now();
while (!stopped && Date.now() < deadline) {
  await Promise.all(agencies.map(poll));
  if (Date.now() - reportedAt >= 60_000) {
    reportedAt = Date.now();
    console.error(agencies.map(({ name, cases }) => `${name}: ${cases.length} cases`).join(', '));
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, POLL_MS);
    wake = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}

schedule.close();
console.log(
  JSON.stringify(
    {
      from: startedAt.toISOString(),
      to: new Date().toISOString(),
      agencies: Object.fromEntries(
        agencies.map(({ name, cases, delays, skipped }) => {
          const medianDelaySeconds = Math.round(delays.sort((a, b) => a - b)[Math.floor(delays.length / 2)] ?? 0);
          return [name, { ...summarize(cases), medianDelaySeconds, skipped }];
        }),
      ),
    },
    null,
    2,
  ),
);
