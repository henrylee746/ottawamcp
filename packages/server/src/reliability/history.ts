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
  /** Day type the timetable ran on `date`. Defaults to `dayTypeOf(date)` when omitted. */
  readonly dayType?: DayType | undefined;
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
  /** Day type the timetable ran on `date`. Defaults to `dayTypeOf(date)` when omitted. */
  readonly dayType?: DayType | undefined;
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
  readonly dayType: DayType;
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
  /** Every recorded trip and its unpacked observations on `date`, as YYYYMMDD. */
  observationsOn(date: number): TripObservations[];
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

/** Bumped when the tables or the record layout change. Formats 1 and 2 are upgraded in place. Any other version is refused. */
const FORMAT = 3;
const FORMAT_WITHOUT_CANCELLATIONS = 1;
const FORMAT_WITHOUT_DAY_TYPE = 2;
const RECORD_BYTES = 10;
/** A delay beyond this is a feed fault, not a late bus. It also keeps a delay within 16 bits. */
export const MAX_DELAY_SECONDS = 3 * 3600;

/**
 * Known Ottawa/Ontario statutory holidays where OC Transpo runs a Sunday timetable,
 * used as fallback when no timetable covers the date.
 */
export const KNOWN_HOLIDAYS: ReadonlySet<number> = new Set([
  20261225, // Christmas Day
  20270101, // New Year's Day
  20270215, // Family Day
  20270326, // Good Friday
  20270524, // Victoria Day
  20270701, // Canada Day
  20270802, // Civic Holiday
  20270906, // Labour Day
  20271011, // Thanksgiving
  20271225, // Christmas Day
]);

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

function toPlainDate(date: number): Temporal.PlainDate {
  return Temporal.PlainDate.from({ year: Math.floor(date / 10_000), month: Math.floor(date / 100) % 100, day: date % 100 });
}

/** Fallback day type from calendar weekday and known holidays, when the timetable does not tell us. */
export function dayTypeOf(date: number): DayType {
  if (KNOWN_HOLIDAYS.has(date)) return 'sunday';
  const weekday = new Date(Date.UTC(Math.floor(date / 10_000), (Math.floor(date / 100) % 100) - 1, date % 100)).getUTCDay();
  return weekday === 6 ? 'saturday' : weekday === 0 ? 'sunday' : 'weekday';
}

export type DayTypeSource = { readonly dayType?: ((serviceDate: Temporal.PlainDate) => DayType | null) | undefined };

/** Day type from what the timetable actually runs on `date`, falling back to `dayTypeOf(date)`. */
export function resolveDayType(date: number, source?: DayTypeSource | null): DayType {
  return source?.dayType?.(toPlainDate(date)) ?? dayTypeOf(date);
}

export const hourOf = (scheduled: number) => Math.floor(scheduled / 3600) % 24;

const CANCELLED_TRIPS = `
CREATE TABLE IF NOT EXISTS cancelled_trips (
  route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, day_type TEXT NOT NULL, start INTEGER NOT NULL,
  PRIMARY KEY (route, date, trip)
) WITHOUT ROWID;
`;
const INDEXES = `
CREATE INDEX IF NOT EXISTS trip_observations_by_date ON trip_observations (date);
CREATE INDEX IF NOT EXISTS cancelled_trips_by_date ON cancelled_trips (date);
`;
const SCHEMA = `
CREATE TABLE trip_observations (
  route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, day_type TEXT NOT NULL, data BLOB NOT NULL,
  PRIMARY KEY (route, date, trip)
) WITHOUT ROWID;
${CANCELLED_TRIPS}
${INDEXES}
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

function parseStoredDayType(raw: unknown, date: number): DayType {
  return raw === 'weekday' || raw === 'saturday' || raw === 'sunday' ? raw : dayTypeOf(date);
}

/**
 * The history in its own file, never in the timetable's, because the daily timetable refresh swaps that file. It opens
 * when first used. Without `write` it only reads a file that is already there.
 *
 * The journal stays at SQLite's default, a rollback journal, not WAL. One process writes once per live-feed check, so
 * there is nothing for WAL to speed up, and the volume then holds one file with no -wal and -shm files beside it.
 */
export function createReliabilityHistory(path: string, { write }: { readonly write: boolean }): ReliabilityHistory {
  let db: DatabaseSync | null = null;
  let hasCancellations = true;
  let hasDayType = true;
  let hasCancellationDayType = true;

  const tableExists = (history: DatabaseSync, name: string) =>
    history.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
  const columnExists = (history: DatabaseSync, table: string, column: string) =>
    history.prepare(`PRAGMA table_info(${table})`).all().some((row) => row['name'] === column);

  function backfillDayType(history: DatabaseSync, table: 'trip_observations' | 'cancelled_trips'): void {
    const update = history.prepare(`UPDATE ${table} SET day_type = ? WHERE date = ?`);
    for (const row of history.prepare(`SELECT DISTINCT date FROM ${table}`).all()) {
      const date = Number(row['date']);
      update.run(dayTypeOf(date), date);
    }
  }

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
      } else if ((version === FORMAT_WITHOUT_CANCELLATIONS || version === FORMAT_WITHOUT_DAY_TYPE) && write) {
        opened.exec('BEGIN');
        try {
          if (!tableExists(opened, 'cancelled_trips')) opened.exec(CANCELLED_TRIPS);
          if (!columnExists(opened, 'trip_observations', 'day_type')) {
            opened.exec("ALTER TABLE trip_observations ADD COLUMN day_type TEXT NOT NULL DEFAULT 'weekday'");
            backfillDayType(opened, 'trip_observations');
          }
          if (!columnExists(opened, 'cancelled_trips', 'day_type')) {
            opened.exec("ALTER TABLE cancelled_trips ADD COLUMN day_type TEXT NOT NULL DEFAULT 'weekday'");
            backfillDayType(opened, 'cancelled_trips');
          }
          opened.exec(`PRAGMA user_version = ${FORMAT}; COMMIT`);
        } catch (error) {
          opened.exec('ROLLBACK');
          throw error;
        }
      } else if (version !== FORMAT && version !== FORMAT_WITHOUT_CANCELLATIONS && version !== FORMAT_WITHOUT_DAY_TYPE) {
        throw new Error(`${path} is reliability history format ${version}, not ${FORMAT}. Delete it to start again.`);
      }
      hasCancellations = tableExists(opened, 'cancelled_trips');
      hasDayType = columnExists(opened, 'trip_observations', 'day_type');
      hasCancellationDayType = hasCancellations && columnExists(opened, 'cancelled_trips', 'day_type');
      if (write) {
        opened.exec('CREATE INDEX IF NOT EXISTS trip_observations_by_date ON trip_observations (date);');
        if (hasCancellations) opened.exec('CREATE INDEX IF NOT EXISTS cancelled_trips_by_date ON cancelled_trips (date);');
      }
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
        'INSERT INTO trip_observations (route, date, trip, day_type, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT (route, date, trip) DO UPDATE SET data = excluded.data, day_type = excluded.day_type',
      );
      history.exec('BEGIN');
      try {
        for (const { route, date, trip, dayType, observations } of trips) {
          const row = find.get(route, date, trip);
          const stored = row ? (row['data'] as Uint8Array) : new Uint8Array(0);
          const known = new Set([...unpackObservations(stored)].map(({ sequence }) => sequence));
          const fresh = observations.filter(({ sequence }) => {
            if (known.has(sequence)) return false;
            known.add(sequence);
            return true;
          });
          if (fresh.length === 0) continue;
          const added = packObservations(fresh);
          const data = new Uint8Array(stored.byteLength + added.byteLength);
          data.set(stored);
          data.set(added, stored.byteLength);
          save.run(route, date, trip, dayType ?? dayTypeOf(date), data);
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
      const save = history.prepare('INSERT OR IGNORE INTO cancelled_trips (route, date, trip, day_type, start) VALUES (?, ?, ?, ?, ?)');
      history.exec('BEGIN');
      try {
        for (const { route, date, trip, dayType, start } of trips) save.run(route, date, trip, dayType ?? dayTypeOf(date), start);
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
      const stopCode = stop === null ? -1 : Number(stop);
      const sql = hasDayType ? 'SELECT date, day_type, data FROM trip_observations WHERE route = ?' : 'SELECT date, data FROM trip_observations WHERE route = ?';
      for (const row of history.prepare(sql).iterate(route)) {
        const date = Number(row['date']);
        const rowDayType = hasDayType ? parseStoredDayType(row['day_type'], date) : dayTypeOf(date);
        if (dayType !== null && rowDayType !== dayType) continue;
        const bytes = row['data'] as Uint8Array;
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let matched = false;
        for (let at = 0; at + RECORD_BYTES <= bytes.byteLength; at += RECORD_BYTES) {
          if (stopCode !== -1 && view.getUint16(at) !== stopCode) continue;
          if (hour !== null && hourOf(view.getUint32(at + 4)) !== hour) continue;
          delays.push(view.getInt16(at + 8));
          matched = true;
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
      const cells = Array.from({ length: 72 }, () => null as Tally | null);
      const stopCode = stop === null ? -1 : Number(stop);
      const history = open();
      const sql = hasDayType ? 'SELECT date, day_type, data FROM trip_observations WHERE route = ?' : 'SELECT date, data FROM trip_observations WHERE route = ?';
      for (const row of history?.prepare(sql).iterate(route) ?? []) {
        const date = Number(row['date']);
        const dayType = hasDayType ? parseStoredDayType(row['day_type'], date) : dayTypeOf(date);
        const dayIdx = dayType === 'weekday' ? 0 : dayType === 'saturday' ? 1 : 2;
        const dayBase = dayIdx * 24;
        const bytes = row['data'] as Uint8Array;
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        let hoursMask = 0;
        for (let at = 0; at + RECORD_BYTES <= bytes.byteLength; at += RECORD_BYTES) {
          if (stopCode !== -1 && view.getUint16(at) !== stopCode) continue;
          const h = hourOf(view.getUint32(at + 4));
          const delay = view.getInt16(at + 8);
          overall.delays.push(delay);
          const idx = dayBase + h;
          let cell = cells[idx];
          if (!cell) cells[idx] = cell = tally();
          cell.delays.push(delay);
          hoursMask |= 1 << h;
        }
        if (hoursMask !== 0) {
          overall.trips += 1;
          overall.days.add(date);
          for (let m = hoursMask; m !== 0; m &= m - 1) {
            const h = 31 - Math.clz32(m & -m);
            const cell = cells[dayBase + h]!;
            cell.trips += 1;
            cell.days.add(date);
          }
        }
      }
      const sampleOf = ({ delays, trips, days }: Tally): DelaySample => ({ delays, trips, days: days.size });
      const outCells = new Map<HourCell, DelaySample>();
      for (let d = 0; d < 3; d++) {
        const dayType = DAY_TYPES[d]!;
        for (let h = 0; h < 24; h++) {
          const cell = cells[d * 24 + h];
          if (cell) outCells.set(`${dayType}:${h}`, sampleOf(cell));
        }
      }
      return { overall: sampleOf(overall), cells: outCells };
    },
    dailyBuckets(date) {
      type Tally = { route: string; hour: number; dayType: DayType; delays: number[]; trips: number };
      const buckets = new Map<string, Tally>();
      const history = open();
      const sql = hasDayType ? 'SELECT route, day_type, data FROM trip_observations WHERE date = ?' : 'SELECT route, data FROM trip_observations WHERE date = ?';
      for (const row of history?.prepare(sql).iterate(date) ?? []) {
        const route = String(row['route']);
        const dayType = hasDayType ? parseStoredDayType(row['day_type'], date) : dayTypeOf(date);
        const byHour: (Tally | null)[] = new Array(24).fill(null);
        let hoursMask = 0;
        const bytes = row['data'] as Uint8Array;
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        for (let at = 0; at + RECORD_BYTES <= bytes.byteLength; at += RECORD_BYTES) {
          const hour = hourOf(view.getUint32(at + 4));
          let bucket = byHour[hour];
          if (!bucket) {
            const key = `${route}:${hour}`;
            bucket = buckets.get(key) ?? null;
            if (!bucket) buckets.set(key, (bucket = { route, hour, dayType, delays: [], trips: 0 }));
            byHour[hour] = bucket;
          }
          bucket.delays.push(view.getInt16(at + 8));
          hoursMask |= 1 << hour;
        }
        for (let m = hoursMask; m !== 0; m &= m - 1) {
          byHour[31 - Math.clz32(m & -m)]!.trips += 1;
        }
      }
      return [...buckets.values()].sort((a, b) => routeOrder.compare(a.route, b.route) || a.hour - b.hour);
    },
    recordedDates() {
      const rows = open()?.prepare('SELECT DISTINCT date FROM trip_observations ORDER BY date').all() ?? [];
      return rows.map((row) => Number(row['date']));
    },
    observationsOn(date) {
      const history = open();
      if (!history) return [];
      const sql = hasDayType ? 'SELECT route, trip, day_type, data FROM trip_observations WHERE date = ?' : 'SELECT route, trip, data FROM trip_observations WHERE date = ?';
      const trips: TripObservations[] = [];
      for (const row of history.prepare(sql).iterate(date)) {
        trips.push({
          route: String(row['route']),
          date,
          trip: String(row['trip']),
          dayType: hasDayType ? parseStoredDayType(row['day_type'], date) : dayTypeOf(date),
          observations: [...unpackObservations(row['data'] as Uint8Array)],
        });
      }
      return trips;
    },
    cancellations({ route, dayType }) {
      const history = open();
      if (!history || !hasCancellations) return [];
      const trips: CancelledTrip[] = [];
      const sql = hasCancellationDayType
        ? 'SELECT date, trip, day_type, start FROM cancelled_trips WHERE route = ?'
        : 'SELECT date, trip, start FROM cancelled_trips WHERE route = ?';
      for (const row of history.prepare(sql).iterate(route)) {
        const date = Number(row['date']);
        const rowDayType = hasCancellationDayType ? parseStoredDayType(row['day_type'], date) : dayTypeOf(date);
        if (dayType !== null && rowDayType !== dayType) continue;
        trips.push({ route, date, trip: String(row['trip']), start: Number(row['start']) });
      }
      return trips;
    },
    coveredDates(route, dayType) {
      const history = open();
      if (!history) return [];
      const dates = new Set<number>();
      const obsSql = hasDayType ? 'SELECT DISTINCT date, day_type FROM trip_observations WHERE route = ?' : 'SELECT DISTINCT date FROM trip_observations WHERE route = ?';
      for (const row of history.prepare(obsSql).iterate(route)) {
        const date = Number(row['date']);
        const rowDayType = hasDayType ? parseStoredDayType(row['day_type'], date) : dayTypeOf(date);
        if (dayType !== null && rowDayType !== dayType) continue;
        dates.add(date);
      }
      if (hasCancellations) {
        const cancelSql = hasCancellationDayType ? 'SELECT DISTINCT date, day_type FROM cancelled_trips WHERE route = ?' : 'SELECT DISTINCT date FROM cancelled_trips WHERE route = ?';
        for (const row of history.prepare(cancelSql).iterate(route)) {
          const date = Number(row['date']);
          const rowDayType = hasCancellationDayType ? parseStoredDayType(row['day_type'], date) : dayTypeOf(date);
          if (dayType !== null && rowDayType !== dayType) continue;
          dates.add(date);
        }
      }
      return [...dates];
    },
    delayOf(route, date, trip, stop) {
      const history = open();
      if (!history) return null;
      const row = history.prepare('SELECT data FROM trip_observations WHERE route = ? AND date = ? AND trip = ?').get(route, date, trip);
      if (!row) return null;
      const stopCode = Number(stop);
      const bytes = row['data'] as Uint8Array;
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      for (let at = 0; at + RECORD_BYTES <= bytes.byteLength; at += RECORD_BYTES) {
        if (view.getUint16(at) === stopCode) return view.getInt16(at + 8);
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
      hasDayType = true;
      hasCancellationDayType = true;
    },
  };
}
