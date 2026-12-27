// Node before 26 has no global Temporal. This adds it, and leaves a native one alone.
import 'temporal-polyfill/global';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { gtfsDbPath } from './db-path.ts';
import { type Feed, type ImportSummary, importGtfs } from './import.ts';
import { refreshGtfs } from './refresh.ts';
import { zipSource } from './sources.ts';

function formatSummary(dbPath: string, summary: ImportSummary, seconds: string): string {
  return (
    `Built ${dbPath} in ${seconds}s: feed ${summary.feedStart}-${summary.feedEnd} (${summary.timezone}), ` +
    `${summary.stopCodes} stop codes, ${summary.trips} trips, ${summary.departures} departures.`
  );
}

async function main(): Promise<void> {
  const rawArgs = process.argv.slice(2);
  const args = rawArgs[0] === '--' ? rawArgs.slice(1) : rawArgs;
  const { values } = parseArgs({ args, options: { zip: { type: 'string' }, 'sto-zip': { type: 'string' }, force: { type: 'boolean' } } });
  const dbPath = gtfsDbPath();
  mkdirSync(dirname(dbPath), { recursive: true });

  const started = performance.now();
  if (values.zip) {
    const feeds: Feed[] = [];
    try {
      feeds.push({ agency: 'oc-transpo', source: await zipSource(values.zip) });
      if (values['sto-zip']) feeds.push({ agency: 'sto', source: await zipSource(values['sto-zip']) });
      const summary = await importGtfs(feeds, dbPath, { imported_at: new Date().toISOString(), source_kind: 'zip' });
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      console.error(formatSummary(dbPath, summary, seconds));
    } finally {
      for (const { source } of feeds) source.close();
    }
    return;
  }

  const result = await refreshGtfs({ dbPath, force: Boolean(values.force) });
  const seconds = ((performance.now() - started) / 1000).toFixed(1);
  switch (result.status) {
    case 'updated':
      console.error(formatSummary(dbPath, result.summary, seconds));
      break;
    case 'not_modified':
      console.error(`Timetable is already up to date (${dbPath}).`);
      break;
    case 'waiting':
      console.error(
        `Kept ${dbPath}: the new ${result.agency} feed has no service on ${result.date}, which is still running. ` +
          'The server takes it once that day is over. --force takes it now.',
      );
      break;
    case 'locked':
      console.error(`Another timetable refresh is already running for ${dbPath}.`);
      break;
  }
}

await main();
