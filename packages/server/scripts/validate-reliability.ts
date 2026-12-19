/**
 * Compares recorded delays with measured arrivals from the vehicle-position feed,
 * estimating arrivals by interpolating along the trip's shape and keeping the 50 m
 * proximity rule for comparison. Reports total recorded observations, matched
 * comparisons, unmatched share, and per-route / per-hour breakdowns.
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
import { createValidationTracker } from '../src/reliability/validate.ts';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { ocTranspoApiKey } from '../src/live/api-key.ts';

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
const tracker = createValidationTracker(schedule);

const startSec = Math.floor(Date.now() / 1000);
const deadlineMs = Date.now() + minutes * 60_000;

console.error(`Watching vehicle positions for ${minutes} minutes. The API key is not printed.`);

while (Date.now() < deadlineMs) {
  const reading = await live.buses();
  if (reading.status === 'checked') tracker.observe(reading.feed.buses);
  await new Promise((resolve) => setTimeout(resolve, 15_000));
}

const endSec = Math.floor(Date.now() / 1000);
const report = tracker.report(history, { startSec, endSec });

history.close();
schedule.close();

console.log(JSON.stringify(report, null, 2));
