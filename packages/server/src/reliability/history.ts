import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * How late buses actually ran, kept as one observation per trip and stop: a service date, a route, a trip, a stop code,
 * the scheduled time and the delay in seconds. Only public timetable and live-feed data, nothing about riders.
 *
 * Observations are packed per trip. A trip has one row, and its observations are 10-byte records in its `data`, so a
 * weekday of about 260,000 observations is about 7,000 rows and 3 MB, not 260,000 rows and 25 MB or more.
 */
export type Observation = {
  /** The timetable's stop sequence on the trip. Tells two visits to one stop apart and keeps a stop from being recorded twice. */
  readonly sequence: number;
  /** The 4-digit stop code. */
  readonly stop: string;
  /** The scheduled time at the stop, in seconds after the start of the service day, as the timetable counts them. Can pass 86,400. */
  readonly scheduled: number;
  /** Seconds after the scheduled time. Negative is early. */
  readonly delay: number;
};

export type TripObservations = {
  readonly route: string;
  /** The service date as the timetable writes it, YYYYMMDD. */
  readonly date: number;
  /** The trip's id in the timetable. */
  readonly trip: string;
  readonly observations: readonly Observation[];
};

export const DAY_TYPES = ['weekday', 'saturday', 'sunday'] as const;
export type DayType = (typeof DAY_TYPES)[number];

export type DelayQuery = {
  readonly route: string;
  readonly stop: string | null;
  readonly dayType: DayType | null;
  /** The hour of the scheduled time on the service day's clock, 0 to 23. */
  readonly hour: number | null;
};

export type CancelledTrip = {
  readonly route: string;
  /** The service date as the timetable writes it, YYYYMMDD. */
  readonly date: number;
  readonly trip: string;
  /** When the trip leaves its first stop, in seconds after the start of the service day. */
  readonly start: number;
};

/** Matching delays, plus how many distinct runs and service dates they came from. */
export type DelaySample = {
  readonly delays: number[];
  /** Matching trip rows. Each row is one trip on one service date. */
  readonly trips: number;
  readonly days: number;
};

export type HourCell = `${DayType}:${number}`;

/** The samples of every day type and hour of a route, and of all of them together. A cell with nothing recorded is absent. */
export type HourlySamples = {
  readonly overall: DelaySample;
  readonly cells: ReadonlyMap<HourCell, DelaySample>;
};

/** Every delay of one route in one hour of one service date. */
export type DailyBucket = {
  readonly route: string;
  /** The hour of the scheduled time on the service day's clock, 0 to 23. */
  readonly hour: number;
  readonly delays: readonly number[];
  /** Trip rows with at least one observation in this hour. */
  readonly trips: number;
};

const routeOrder = new Intl.Collator('en', { numeric: true });

export type ReliabilityHistory = {
  /** Adds observations, skipping any whose trip and stop sequence are already there. Throws when the file cannot be written. */
  record(trips: readonly TripObservations[], now: Temporal.Instant): void;
  /** Adds cancelled trips, skipping any already stored. Throws when the file cannot be written. */
  recordCancellations(trips: readonly CancelledTrip[], now: Temporal.Instant): void;
  /** The delays in seconds of every observation that matches, in no particular order, with the trip and day counts. Empty when nothing was recorded. */
  delays(query: DelayQuery): DelaySample;
  /** What `delays` gives for each day type and hour of the route, and for none, read in one pass. */
  sampleByHour(route: string, stop: string | null): HourlySamples;
  /** Every route and hour of one service date, as YYYYMMDD, read in one pass, in route number order then hour. Empty when nothing was recorded. */
  dailyBuckets(date: number): DailyBucket[];
  /** Service dates with an observation, as YYYYMMDD, oldest first. */
  recordedDates(): number[];
  /** The recorded delay of one trip at one stop, or null when that stop was not recorded. */
  delayOf(route: string, date: number, trip: string, stop: string): number | null;
  /** Cancelled trips of the route, filtered by day type. Stop and hour are applied by the caller from the timetable. */
  cancellations(query: Pick<DelayQuery, 'route' | 'dayType'>): CancelledTrip[];
  /** Service dates that have an observation or a cancellation for the route, filtered by day type. */
  coveredDates(route: string, dayType: DayType | null): number[];
  /** When the first observation was recorded, or null when none has been. */
  recordingSince(): string | null;
  /** Deletes the observations of service dates before `date`, as YYYYMMDD. Returns how many trips went. */
  prune(date: number): number;
  close(): void;
};

/** Bumped when the tables or the record layout change. Format 1 is upgraded in place. Any other version is refused. */
const FORMAT = 2;
const FORMAT_WITHOUT_CANCELLATIONS = 1;
const RECORD_BYTES = 10;
/** A delay beyond this is a feed fault, not a late bus. It also keeps a delay within 16 bits. */
export const MAX_DELAY_SECONDS = 3 * 3600;

/** stop (u16), sequence (u16), scheduled (u32), delay (i16), all big-endian. A stop code is 4 digits, so it fits 16 bits. */
export function packObservations(observations: readonly Observation[]): Uint8Array {
  const bytes = new Uint8Array(observations.length * RECORD_BYTES);
  const view = new DataView(bytes.buffer);
  observations.forEach(({ stop, sequence, scheduled, delay }, i) => {
    const at = i * RECORD_BYTES;
    view.setUint16(at, Number(stop));
    view.setUint16(at + 2, sequence);
    view.setUint32(at + 4, scheduled);
    view.setInt16(at + 8, delay);
  });
  return bytes;
}

export function* unpackObservations(bytes: Uint8Array): Generator<Observation> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let at = 0; at + RECORD_BYTES <= bytes.byteLength; at += RECORD_BYTES) {
    yield { stop: String(view.getUint16(at)).padStart(4, '0'), sequence: view.getUint16(at + 2), scheduled: view.getUint32(at + 4), delay: view.getInt16(at + 8) };
  }
}

/** Weekday, Saturday or Sunday of a service date. Holidays are not told apart: the timetable's holiday service is not recorded. */
export function dayTypeOf(date: number): DayType {
  const weekday = new Date(Date.UTC(Math.floor(date / 10_000), (Math.floor(date / 100) % 100) - 1, date % 100)).getUTCDay();
  return weekday === 6 ? 'saturday' : weekday === 0 ? 'sunday' : 'weekday';
}

export const hourOf = (scheduled: number) => Math.floor(scheduled / 3600) % 24;

const CANCELLED_TRIPS = `
CREATE TABLE IF NOT EXISTS cancelled_trips (
  route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, start INTEGER NOT NULL,
  PRIMARY KEY (route, date, trip)
) WITHOUT ROWID;
`;
const SCHEMA = `
CREATE TABLE trip_observations (
  route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, data BLOB NOT NULL,
  PRIMARY KEY (route, date, trip)
) WITHOUT ROWID;
${CANCELLED_TRIPS}
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

/**
 * The history in its own file, never in the timetable's, because the daily timetable refresh swaps that file. It opens
 * when first used. Without \`write\` it only reads a file that is already there.
 *
 * The journal stays at SQLite's default, a rollback journal, not WAL. One process writes once per live-feed check, so
 * there is nothing for WAL to speed up, and the volume then holds one file with no -wal and -shm files beside it.
 */
export function createReliabilityHistory(path: string, { write }: { readonly write: boolean }): ReliabilityHistory {
  let db: DatabaseSync | null = null;
  let hasCancellations = true;

  const tableExists = (history: DatabaseSync, name: string) =>
    history.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;

  /** Only recording makes the file. Reading before there is one finds nothing. */
  function open(create = false): DatabaseSync | null {
    if (db) return db;
    if (!(create && write) && !existsSync(path)) return null;
    if (write) mkdirSync(dirname(path), { recursive: true });
    const opened = new DatabaseSync(path, { readOnly: !write });
    try {
      const version = Number(opened.prepare('PRAGMA user_version').get()?.['user_version']);
      if (version === 0 && write) {
        opened.exec(`BEGIN; ${SCHEMA} PRAGMA user_version = ${FORMAT}; COMMIT`);
      } else if (version === FORMAT_WITHOUT_CANCELLATIONS && write) {
        // Format 1 kept the same trip rows. Add the cancellations table and keep those trips.
        opened.exec(`BEGIN; ${CANCELLED_TRIPS} PRAGMA user_version = ${FORMAT}; COMMIT`);
      } else if (version !== FORMAT && version !== FORMAT_WITHOUT_CANCELLATIONS) {
        throw new Error(`${path} is reliability history format ${version}, not ${FORMAT}. Delete it to start again.`);
      }
      hasCancellations = tableExists(opened, 'cancelled_trips');
    } catch (error) {
      opened.close();
      throw error;
    }
    return (db = opened);
  }

  return {
    record(trips, now) {
      const history = open(true);
      if (!history) return;
      const find = history.prepare('SELECT data FROM trip_observations WHERE route = ? AND date = ? AND trip = ?');
      const save = history.prepare(
        'INSERT INTO trip_observations (route, date, trip, data) VALUES (?, ?, ?, ?) ON CONFLICT (route, date, trip) DO UPDATE SET data = excluded.data',
      );
      history.exec('BEGIN');
      try {
        for (const { route, date, trip, observations } of trips) {
          const row = find.get(route, date, trip);
          const stored = row ? (row['data'] as Uint8Array) : new Uint8Array(0);
          const known = new Set([...unpackObservations(stored)].map(({ sequence }) => sequence));
          const fresh = observations.filter(({ sequence }) => !known.has(sequence));
          if (fresh.length === 0) continue;
          const added = packObservations(fresh);
          const data = new Uint8Array(stored.byteLength + added.byteLength);
          data.set(stored);
          data.set(added, stored.byteLength);
          save.run(route, date, trip, data);
        }
        history.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('recording_since', ?)").run(now.toString());
        history.exec('COMMIT');
      } catch (error) {
        history.exec('ROLLBACK');
        throw error;
      }
    },
    recordCancellations(trips, now) {
      const history = open(true);
      if (!history) return;
      const save = history.prepare('INSERT OR IGNORE INTO cancelled_trips (route, date, trip, start) VALUES (?, ?, ?, ?)');
      history.exec('BEGIN');
      try {
        for (const { route, date, trip, start } of trips) save.run(route, date, trip, start);
        history.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('recording_since', ?)").run(now.toString());
        history.exec('COMMIT');
      } catch (error) {
        history.exec('ROLLBACK');
        throw error;
      }
    },
    delays({ route, stop, dayType, hour }) {
      const history = open();
      if (!history) return { delays: [], trips: 0, days: 0 };
      const delays: number[] = [];
      let trips = 0;
      const days = new Set<number>();
      for (const row of history.prepare('SELECT date, data FROM trip_observations WHERE route = ?').iterate(route)) {
        const date = Number(row['date']);
        if (dayType !== null && dayTypeOf(date) !== dayType) continue;
        let matched = false;
        for (const observation of unpackObservations(row['data'] as Uint8Array)) {
          if ((stop === null || observation.stop === stop) && (hour === null || hourOf(observation.scheduled) === hour)) {
            delays.push(observation.delay);
            matched = true;
          }
        }
        if (!matched) continue;
        trips += 1;
        days.add(date);
      }
      return { delays, trips, days: days.size };
    },
    sampleByHour(route, stop) {
      type Tally = { delays: number[]; trips: number; days: Set<number> };
      const tally = (): Tally => ({ delays: [], trips: 0, days: new Set() });
      const overall = tally();
      const cells = new Map<HourCell, Tally>();
      const history = open();
      for (const row of history?.prepare('SELECT date, data FROM trip_observations WHERE route = ?').iterate(route) ?? []) {
        const date = Number(row['date']);
        const dayType = dayTypeOf(date);
        const matched = new Set<Tally>();
        for (const observation of unpackObservations(row['data'] as Uint8Array)) {
          if (stop !== null && observation.stop !== stop) continue;
          const key: HourCell = `${dayType}:${hourOf(observation.scheduled)}`;
          let cell = cells.get(key);
          if (!cell) cells.set(key, (cell = tally()));
          for (const sample of [overall, cell]) {
            sample.delays.push(observation.delay);
            matched.add(sample);
          }
        }
        for (const sample of matched) {
          sample.trips += 1;
          sample.days.add(date);
        }
      }
      const sampleOf = ({ delays, trips, days }: Tally): DelaySample => ({ delays, trips, days: days.size });
      return { overall: sampleOf(overall), cells: new Map([...cells].map(([key, cell]) => [key, sampleOf(cell)])) };
    },
    dailyBuckets(date) {
      type Tally = { route: string; hour: number; delays: number[]; trips: number };
      const buckets = new Map<string, Tally>();
      for (const row of open()?.prepare('SELECT route, data FROM trip_observations WHERE date = ?').iterate(date) ?? []) {
        const route = String(row['route']);
        const touched = new Set<Tally>();
        for (const observation of unpackObservations(row['data'] as Uint8Array)) {
          const hour = hourOf(observation.scheduled);
          const key = `${route}:${hour}`;
          let bucket = buckets.get(key);
          if (!bucket) buckets.set(key, (bucket = { route, hour, delays: [], trips: 0 }));
          bucket.delays.push(observation.delay);
          touched.add(bucket);
        }
        for (const bucket of touched) bucket.trips += 1;
      }
      return [...buckets.values()].sort((a, b) => routeOrder.compare(a.route, b.route) || a.hour - b.hour);
    },
    recordedDates() {
      const rows = open()?.prepare('SELECT DISTINCT date FROM trip_observations ORDER BY date').all() ?? [];
      return rows.map((row) => Number(row['date']));
    },
    cancellations({ route, dayType }) {
      const history = open();
      if (!history || !hasCancellations) return [];
      const trips: CancelledTrip[] = [];
      for (const row of history.prepare('SELECT date, trip, start FROM cancelled_trips WHERE route = ?').iterate(route)) {
        const date = Number(row['date']);
        if (dayType !== null && dayTypeOf(date) !== dayType) continue;
        trips.push({ route, date, trip: String(row['trip']), start: Number(row['start']) });
      }
      return trips;
    },
    coveredDates(route, dayType) {
      const history = open();
      if (!history) return [];
      const dates = new Set<number>();
      const rows = hasCancellations
        ? history.prepare('SELECT date FROM trip_observations WHERE route = ? UNION SELECT date FROM cancelled_trips WHERE route = ?').iterate(route, route)
        : history.prepare('SELECT date FROM trip_observations WHERE route = ?').iterate(route);
      for (const row of rows) {
        const date = Number(row['date']);
        if (dayType !== null && dayTypeOf(date) !== dayType) continue;
        dates.add(date);
      }
      return [...dates];
    },
    delayOf(route, date, trip, stop) {
      const history = open();
      if (!history) return null;
      const row = history.prepare('SELECT data FROM trip_observations WHERE route = ? AND date = ? AND trip = ?').get(route, date, trip);
      if (!row) return null;
      for (const observation of unpackObservations(row['data'] as Uint8Array)) {
        if (observation.stop === stop) return observation.delay;
      }
      return null;
    },
    recordingSince() {
      const row = open()?.prepare("SELECT value FROM meta WHERE key = 'recording_since'").get();
      return row ? String(row['value']) : null;
    },
    prune(date) {
      const history = open();
      if (!history) return 0;
      const observations = Number(history.prepare('DELETE FROM trip_observations WHERE date < ?').run(date).changes);
      if (hasCancellations) history.prepare('DELETE FROM cancelled_trips WHERE date < ?').run(date);
      return observations;
    },
    close() {
      db?.close();
      db = null;
      hasCancellations = true;
    },
  };
}
