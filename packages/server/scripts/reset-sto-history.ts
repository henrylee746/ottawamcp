/**
 * Deletes every STO row from the reliability history, so STO's figures start again. OC Transpo's rows stay. It also
 * takes STO's lines out of the daily CSV summaries. Without --yes it only counts what would go. It can run while the
 * server records.
 *
 * Run it after the server with the passed-stop fix is deployed, or the same skew is recorded again.
 *
 *   node scripts/reset-sto-history.ts --db /data/reliability.sqlite
 *   node scripts/reset-sto-history.ts --db /data/reliability.sqlite --yes
 *
 * --exports names the CSV folder when it is not `exports` beside the history.
 */
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';

const { values } = parseArgs({ options: { db: { type: 'string' }, exports: { type: 'string' }, yes: { type: 'boolean', default: false } } });
if (values.db === undefined || !existsSync(values.db)) {
  console.error('Give --db with the path of an existing reliability.sqlite.');
  process.exit(1);
}

const db = new DatabaseSync(values.db);
// The server may hold the file for a moment while it records.
db.exec('PRAGMA busy_timeout = 10000');
const version = Number(db.prepare('PRAGMA user_version').get()?.['user_version']);
if (version !== 4) {
  console.error(`${values.db} is history format ${version}. This script reads format 4, the first that names an agency.`);
  process.exit(1);
}

const count = (table: 'trip_observations' | 'cancelled_trips') => Number(db.prepare(`SELECT count(*) AS n FROM ${table} WHERE agency = 'sto'`).get()?.['n']);
const trips = count('trip_observations');
const cancellations = count('cancelled_trips');

const dir = values.exports ?? join(dirname(values.db), 'exports');
const files = existsSync(dir) ? readdirSync(dir).filter((name) => /^reliability-\d{4}-\d{2}-\d{2}\.csv$/.test(name)) : [];
const withSto = files.filter((name) => /^sto,/m.test(readFileSync(join(dir, name), 'utf8')));

console.log(`STO trips: ${trips}. STO cancellations: ${cancellations}. CSV summaries with STO lines: ${withSto.length}.`);

if (!values.yes) {
  console.log('Nothing was changed. Add --yes to delete them.');
} else {
  db.exec('BEGIN IMMEDIATE');
  db.exec("DELETE FROM trip_observations WHERE agency = 'sto'");
  db.exec("DELETE FROM cancelled_trips WHERE agency = 'sto'");
  db.exec("DELETE FROM meta WHERE key = 'recording_since:sto'");
  db.exec('COMMIT');
  for (const name of withSto) {
    const path = join(dir, name);
    const lines = readFileSync(path, 'utf8').split('\n').filter((line) => !line.startsWith('sto,'));
    // A summary with only its header left says nothing, and none is written for a date without observations.
    if (lines.filter((line) => line !== '').length <= 1) rmSync(path);
    else {
      writeFileSync(`${path}.tmp`, lines.join('\n'));
      renameSync(`${path}.tmp`, path);
    }
  }
  console.log('Deleted. STO recording starts again with the next stops passed.');
}
db.close();
