import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importGtfs } from '../src/schedule/import.ts';
import { openSchedule, type Schedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';

export const FIXTURES = join(import.meta.dirname, 'fixtures');

/** Imports the hand-written GTFS fixture into a fresh database file and returns its path. */
export async function buildFixtureDb(): Promise<string> {
  const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-')), 'gtfs.sqlite');
  await importGtfs(directorySource(join(FIXTURES, 'gtfs')), path);
  return path;
}

export async function fixtureSchedule(): Promise<Schedule> {
  const schedule = openSchedule(await buildFixtureDb());
  if (!schedule) throw new Error('fixture database was not built');
  return schedule;
}
