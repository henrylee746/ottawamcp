/**
 * Writes the daily route-by-hour reliability summary CSV of recorded service dates.
 *
 *   node --import temporal-polyfill/global scripts/export-reliability.ts                     yesterday in Ottawa
 *   node --import temporal-polyfill/global scripts/export-reliability.ts --date 2027-03-09
 *   node --import temporal-polyfill/global scripts/export-reliability.ts --all --out exports
 *   node --import temporal-polyfill/global scripts/export-reliability.ts --date 2027-03-09 --stdout
 *
 * Reads the history named by OTTAWA_RELIABILITY_DB, else the one beside the timetable. Writes to --out, else
 * OTTAWA_RELIABILITY_EXPORT_DIR, else `exports` beside the history. A file already there is kept.
 */
import { parseArgs } from 'node:util';
import { formatGtfsDate, dailyReliabilityCsv, parseIsoDate, writeDailyReliabilityExport, yesterdayIn } from '../src/reliability/export.ts';
import { createReliabilityHistory } from '../src/reliability/history.ts';
import { reliabilityConfig, reliabilityExportDir } from '../src/reliability/recorder.ts';
import { gtfsDbPath } from '../src/schedule/db-path.ts';

const TIMEZONE = 'America/Toronto';

const { values } = parseArgs({
  options: { date: { type: 'string' }, all: { type: 'boolean', default: false }, out: { type: 'string' }, stdout: { type: 'boolean', default: false } },
});

if (values.all && values.date !== undefined) {
  console.error('Give --date or --all, not both.');
  process.exit(1);
}
if (values.all && values.stdout) {
  console.error('--stdout prints one date. Leave out --all.');
  process.exit(1);
}
const date = values.date === undefined ? yesterdayIn(Temporal.Now.instant(), TIMEZONE) : parseIsoDate(values.date);
if (date === null) {
  console.error(`"${values.date}" is not a date. Use YYYY-MM-DD.`);
  process.exit(1);
}

const config = reliabilityConfig(gtfsDbPath(), true);
const history = createReliabilityHistory(config.path, { write: false });
try {
  if (values.stdout) {
    const csv = dailyReliabilityCsv(history, date);
    if (csv === null) {
      console.error(`Nothing was recorded on ${formatGtfsDate(date)}.`);
      process.exitCode = 1;
    } else {
      process.stdout.write(csv);
    }
  } else {
    const dir = values.out ?? reliabilityExportDir(config);
    for (const each of values.all ? history.recordedDates() : [date]) {
      const { written, path, rows } = writeDailyReliabilityExport(history, dir, each);
      console.error(written ? `Wrote ${rows} rows to ${path}.` : `Skipped ${formatGtfsDate(each)}: ${path} is already there or nothing was recorded.`);
    }
  }
} finally {
  history.close();
}
