import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import { importGtfs } from '../src/schedule/import.ts';
import { openSchedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';
import { FIXTURES } from './helpers.ts';

test('rebuilding replaces the database in place and clears temp files a crashed run left behind', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-import-'));
  const dbPath = join(dir, 'gtfs.sqlite');
  writeFileSync(`${dbPath}.tmp-99999`, 'half-written');

  await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) }], dbPath);
  const summary = await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) }], dbPath);

  assert.deepEqual(readdirSync(dir), ['gtfs.sqlite']);
  assert.equal(summary.departures, 8); // 12 stop_times rows, 4 with pickup_type=1
  const schedule = openSchedule(dbPath);
  assert.equal(schedule?.stops.length, 4);
  assert.equal(schedule?.feedEnd.toString(), '2027-11-10');
});

test('a failed import keeps the previous database', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-import-'));
  const dbPath = join(dir, 'gtfs.sqlite');
  await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) }], dbPath);

  await assert.rejects(importGtfs([{ agency: 'oc-transpo', source: directorySource(join(dir, 'missing')) }], dbPath));

  assert.deepEqual(readdirSync(dir), ['gtfs.sqlite']);
  assert.equal(openSchedule(dbPath)?.stops.length, 4);
});

test('a database built by an older version asks for a rebuild instead of failing in SQL', () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'ottawamcp-import-')), 'gtfs.sqlite');
  const old = new DatabaseSync(dbPath);
  old.exec('CREATE TABLE meta (key TEXT, value TEXT); CREATE TABLE departures (stop INTEGER, secs INTEGER);');
  old.close();

  assert.throws(
    () => openSchedule(dbPath),
    (error) => error instanceof ToolError && error.code === 'OUTDATED_DATABASE' && error.message.includes('bun run build:gtfs'),
  );
});
