/**
 * Watches STO's trip updates and vehicle positions together, to tell why recorded STO trips hold so few stops and how
 * far the recorded delays are from the buses themselves. It records into a temporary file, never the real history.
 *
 *   node --import temporal-polyfill/global scripts/check-sto-feed.ts
 *   node --import temporal-polyfill/global scripts/check-sto-feed.ts --minutes 30
 *
 * Needs STO_PUBLIC_KEY and STO_PRIVATE_KEY or packages/server/data/sto.env. Neither is printed. It makes 40 requests
 * per 10 minutes. STO allows 120 per key, and a server recording with the same key uses up to 60.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stoApiKeys } from '../src/live/api-key.ts';
import { createStoLiveFeed } from '../src/live/sto-feed.ts';
import { createReliabilityHistory } from '../src/reliability/history.ts';
import { gtfsDbPath } from '../src/schedule/db-path.ts';
import { openSchedule } from '../src/schedule/schedule.ts';
import { createStoCheck } from './sto-feed-check.ts';

const minutes = Number(process.argv.includes('--minutes') ? process.argv[process.argv.indexOf('--minutes') + 1] : 60);
if (!Number.isFinite(minutes) || minutes <= 0) {
  console.error('Use --minutes with a positive number.');
  process.exit(1);
}

const keys = stoApiKeys();
if (!keys) {
  console.error('No STO API key is set. Put STO_PUBLIC_KEY and STO_PRIVATE_KEY in the environment or in packages/server/data/sto.env.');
  process.exit(1);
}

const dbPath = gtfsDbPath();
const schedule = openSchedule(dbPath);
if (!schedule) {
  console.error(`No timetable at ${dbPath}. Build it with bun run build:gtfs.`);
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-sto-check-'));
const history = createReliabilityHistory(join(dir, 'reliability.sqlite'), { write: true });
const live = createStoLiveFeed(keys);
const check = createStoCheck(schedule, history);
const deadlineMs = Date.now() + minutes * 60_000;

console.error(`Watching STO for ${minutes} minutes. The keys are not printed. Ctrl+C stops early and still reports.`);
let stopped = false;
process.once('SIGINT', () => (stopped = true));

while (!stopped && Date.now() < deadlineMs) {
  const [trips, buses] = await Promise.all([live.trips(), live.buses()]);
  if (trips.status === 'checked') check.trips(trips.feed, Temporal.Now.instant());
  else console.error(trips.reason);
  if (buses.status === 'checked') check.buses(buses.feed.buses);
  else console.error(buses.reason);
  // Just past the 30 second cache, so every turn reads a new copy.
  await new Promise((resolve) => setTimeout(resolve, 30_500));
}

console.log(JSON.stringify(check.report(), null, 2));
history.close();
schedule.close();
rmSync(dir, { recursive: true, force: true });
