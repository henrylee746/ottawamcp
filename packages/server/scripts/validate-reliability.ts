/**
 * Compares recorded delays with a measured arrival from the vehicle-position feed.
 * The first position within 50 m of a stop is treated as the bus arriving there.
 *
 *   node --import temporal-polyfill/global scripts/validate-reliability.ts
 *   node --import temporal-polyfill/global scripts/validate-reliability.ts --minutes 30
 *
 * Needs OC_TRANSPO_API_KEY or packages/server/data/oc-transpo.env. The key is never printed.
 */
import { gtfsDbPath } from '../src/schedule/db-path.ts';
import { openSchedule } from '../src/schedule/schedule.ts';
import { createReliabilityHistory } from '../src/reliability/history.ts';
import { reliabilityConfig } from '../src/reliability/recorder.ts';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { ocTranspoApiKey } from '../src/live/api-key.ts';
import { distanceMeters } from '../src/geo.ts';
import { serviceDayOrigin } from '../src/schedule/service-day.ts';

const NEAR_METRES = 50;
const minutes = Number(process.argv.includes('--minutes') ? process.argv[process.argv.indexOf('--minutes') + 1] : 60);
if (!Number.isFinite(minutes) || minutes <= 0) {
  console.error('Use --minutes with a positive number.');
  process.exit(1);
}

const key = ocTranspoApiKey();
if (!key) {
  console.error('No OC Transpo API key is set. Put OC_TRANSPO_API_KEY in the environment or in packages/server/data/oc-transpo.env.');
  process.exit(1);
}

const dbPath = gtfsDbPath();
const schedule = openSchedule(dbPath);
if (!schedule) {
  console.error(`No timetable at ${dbPath}. Build it with bun run build:gtfs.`);
  process.exit(1);
}

const config = reliabilityConfig(dbPath, true);
const history = createReliabilityHistory(config.path, { write: false });
const live = createLiveFeed(key);
const arrivals = new Map<string, number>();
const deadline = Date.now() + minutes * 60_000;

console.error(`Watching vehicle positions for ${minutes} minutes. The API key is not printed.`);

while (Date.now() < deadline) {
  const reading = await live.buses();
  if (reading.status === 'checked') {
    for (const bus of reading.feed.buses) {
      const times = schedule.tripTimes(bus.trip.id);
      if (!times) continue;
      for (const call of times.calls.values()) {
        if (!call.stop) continue;
        const stop = schedule.stop(call.stop);
        if (!stop) continue;
        if (distanceMeters(bus.location, stop.location) > NEAR_METRES) continue;
        const id = `${bus.trip.date}:${bus.trip.id}:${call.stop}`;
        if (!arrivals.has(id)) arrivals.set(id, bus.seenAt);
      }
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 15_000));
}

const diffs: number[] = [];
for (const [id, seenAt] of arrivals) {
  const [dateText, trip, stop] = id.split(':');
  const date = Number(dateText);
  const times = schedule.tripTimes(trip!);
  if (!times) continue;
  const call = [...times.calls.values()].find((candidate) => candidate.stop === stop);
  if (!call) continue;
  const origin = serviceDayOrigin(
    Temporal.PlainDate.from({ year: Math.floor(date / 10_000), month: Math.floor(date / 100) % 100, day: date % 100 }),
    schedule.timezone,
  ).epochMilliseconds / 1000;
  const measured = seenAt - (origin + call.depart);
  const recorded = history.delayOf(times.route, date, trip!, stop!);
  if (recorded === null) continue;
  diffs.push(Math.abs(recorded - measured));
}

history.close();
schedule.close();

if (diffs.length === 0) {
  console.log(JSON.stringify({ samples: 0, medianAbsSeconds: null, within60: null, over180: null }));
  process.exit(0);
}

const sorted = [...diffs].sort((a, b) => a - b);
const median = sorted[Math.ceil(sorted.length / 2) - 1]!;
const within60 = diffs.filter((diff) => diff <= 60).length / diffs.length;
const over180 = diffs.filter((diff) => diff > 180).length / diffs.length;
console.log(JSON.stringify({ samples: diffs.length, medianAbsSeconds: median, within60, over180 }));
