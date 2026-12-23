import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createReliabilityHistory } from '../src/reliability/history.ts';

const script = fileURLToPath(new URL('../scripts/reset-sto-history.ts', import.meta.url));
const NOW = Temporal.Instant.from('2027-03-09T14:00:00Z');

test('deletes STO history and summary lines only when told to, and leaves OC Transpo’s', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-reset-sto-'));
  const db = join(dir, 'reliability.sqlite');
  const history = createReliabilityHistory(db, { write: true });
  for (const [agency, stop] of [['oc-transpo', '3009'], ['sto', 'STO_A']] as const) {
    const trip = { agency, route: '7', date: 20270309, trip: `${agency}-t`, dayType: 'weekday' } as const;
    history.record([{ ...trip, observations: [{ sequence: 1, stop, scheduled: 28_800, delay: 60 }] }], NOW);
    history.recordCancellations([{ ...trip, trip: `${agency}-c`, start: 28_800 }], NOW);
  }
  mkdirSync(join(dir, 'exports'));
  const both = join(dir, 'exports', 'reliability-2027-03-09.csv');
  const stoOnly = join(dir, 'exports', 'reliability-2027-03-08.csv');
  writeFileSync(both, 'agency,route\noc-transpo,7\nsto,7\n');
  writeFileSync(stoOnly, 'agency,route\nsto,7\n');
  const run = (...args: string[]) => execFileSync(process.execPath, [script, '--db', db, ...args], { encoding: 'utf8' });
  const rows = (agency: 'oc-transpo' | 'sto') => history.delays({ agency, route: '7', stop: null, dayType: null, hour: null }).delays.length;

  assert.match(run(), /STO trips: 1\. STO cancellations: 1\. CSV summaries with STO lines: 2\./);
  assert.equal(rows('sto'), 1);

  run('--yes');
  assert.equal(rows('sto'), 0);
  assert.equal(rows('oc-transpo'), 1);
  assert.equal(history.recordingSince('sto'), null);
  assert.notEqual(history.recordingSince('oc-transpo'), null);
  assert.equal(history.cancellations({ agency: 'sto', route: '7', dayType: null }).length, 0);
  assert.equal(history.cancellations({ agency: 'oc-transpo', route: '7', dayType: null }).length, 1);
  assert.equal(readFileSync(both, 'utf8'), 'agency,route\noc-transpo,7\n');
  assert.equal(existsSync(stoOnly), false);
  history.close();
});
