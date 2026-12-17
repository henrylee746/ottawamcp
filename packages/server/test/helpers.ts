import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importGtfs } from '../src/schedule/import.ts';
import { openSchedule, type Schedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';
import { createTrafficFeeds, type FetchJson, type TrafficFeeds } from '../src/traffic/feeds.ts';

export const FIXTURES = join(import.meta.dirname, 'fixtures');

/** Imports the hand-written GTFS fixture into a fresh database file and returns its path. */
export async function buildFixtureDb(): Promise<string> {
  const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-')), 'gtfs.sqlite');
  await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) }], path);
  return path;
}

export async function fixtureSchedule(): Promise<Schedule> {
  const schedule = openSchedule(await buildFixtureDb());
  if (!schedule) throw new Error('fixture database was not built');
  return schedule;
}

export function readFixture(name: string): unknown {
  return JSON.parse(readFileSync(join(FIXTURES, name), 'utf8'));
}

/** Traffic feeds backed by fixture JSON. Records every URL requested. */
export function fixtureTraffic(overrides: Partial<Record<'events-en' | 'events-fr' | 'park', unknown>> = {}) {
  const requested: string[] = [];
  let clock = 0;
  const fetch: FetchJson = async (url) => {
    requested.push(url);
    if (url.includes('/events?accept-language=fr')) return overrides['events-fr'] ?? readFixture('events.json');
    if (url.includes('/events')) return overrides['events-en'] ?? readFixture('events.json');
    if (url.includes('/park_and_ride')) return overrides['park'] ?? readFixture('park_and_ride.json');
    throw new Error(`unexpected URL ${url}`);
  };
  const traffic: TrafficFeeds = createTrafficFeeds(fetch, () => clock);
  return { traffic, requested, advance: (ms: number) => (clock += ms) };
}
