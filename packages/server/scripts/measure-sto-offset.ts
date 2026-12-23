/**
 * Saves STO's trip updates and vehicle positions for a while, then compares STO's times for passed stops with passage
 * times measured from the positions.
 *
 *   node --import temporal-polyfill/global scripts/measure-sto-offset.ts --dir /tmp/sto --minutes 60
 *   node --import temporal-polyfill/global scripts/measure-sto-offset.ts --dir /tmp/sto                # analyse again
 *   node --import temporal-polyfill/global scripts/measure-sto-offset.ts --dir /tmp/sto --stop 5138    # one stop's buses
 *
 * --stop lists each bus at one stop with the times by both feeds, to check against a clock while watching the stop.
 * Capturing needs STO_PUBLIC_KEY and STO_PRIVATE_KEY or data/sto.env, and makes 40 requests per 10 minutes. STO allows
 * 120 per key, and a server recording with the same key uses up to 60.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { stoApiKeys } from '../src/live/api-key.ts';
import { stoRequestUrl } from '../src/live/sto-feed.ts';
import { gtfsDbPath } from '../src/schedule/db-path.ts';
import { openSchedule } from '../src/schedule/schedule.ts';
import { passages, summarise, type Capture } from './sto-offset.ts';

const { values } = parseArgs({ options: { dir: { type: 'string' }, minutes: { type: 'string', default: '0' }, stop: { type: 'string' } } });
const minutes = Number(values.minutes);
if (values.dir === undefined || !Number.isFinite(minutes) || minutes < 0) {
  console.error('Give --dir for the saved feeds, and --minutes to capture first.');
  process.exit(1);
}
const dir = values.dir;

const schedule = openSchedule(gtfsDbPath());
if (!schedule) {
  console.error(`No timetable at ${gtfsDbPath()}. Build it with bun run build:gtfs.`);
  process.exit(1);
}

if (minutes > 0) {
  const keys = stoApiKeys();
  if (!keys) {
    console.error('No STO API key is set. Put STO_PUBLIC_KEY and STO_PRIVATE_KEY in the environment or in packages/server/data/sto.env.');
    process.exit(1);
  }
  mkdirSync(dir, { recursive: true });
  const deadline = Date.now() + minutes * 60_000;
  while (Date.now() < deadline) {
    await Promise.all(
      (['trip', 'vehicule'] as const).map(async (file) => {
        try {
          const response = await fetch(stoRequestUrl(file, keys.publicKey, keys.privateKey, new Date()), { signal: AbortSignal.timeout(8_000) });
          if (!response.ok) return console.error(`${file}: HTTP ${response.status}`);
          writeFileSync(join(dir, `${Date.now()}.${file}`), new Uint8Array(await response.arrayBuffer()));
        } catch (error) {
          console.error(`${file}: ${error instanceof Error ? error.name : 'failed'}`);
        }
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 30_000));
  }
}

const captures: Capture[] = readdirSync(dir).flatMap((name) => {
  // A name ends `<milliseconds>.<feed>`, with or without a counter in front.
  const match = /(\d{13})\.(trip|vehicule)$/.exec(name);
  return match ? [{ file: match[2] as Capture['file'], fetchedAt: Number(match[1]) / 1000, bytes: readFileSync(join(dir, name)) }] : [];
});
const result = passages(captures, schedule);

if (values.stop === undefined) console.log(JSON.stringify(summarise(result), null, 2));
else {
  const clock = (at: number | null) =>
    at === null ? '   -    ' : Temporal.Instant.fromEpochMilliseconds(Math.round(at) * 1000).toZonedDateTimeISO(schedule.timezone).toPlainTime().toString({ smallestUnit: 'second' });
  console.log('route  scheduled  STO arrive  STO depart  from positions');
  for (const passage of result.passages.filter((p) => p.stopId === values.stop).sort((a, b) => a.scheduledDepart - b.scheduledDepart)) {
    console.log(`${passage.route.padEnd(6)} ${clock(passage.scheduledDepart)}   ${clock(passage.feedArrive)}    ${clock(passage.feedDepart)}    ${clock(passage.byShape)}`);
  }
}
schedule.close();
