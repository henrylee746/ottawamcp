import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parse } from 'csv-parse';
import type { GtfsSource } from './sources.ts';
import { isStopCode } from './stop-code.ts';

export type ImportSummary = {
  readonly feedStart: number;
  readonly feedEnd: number;
  readonly timezone: string;
  readonly stopCodes: number;
  readonly trips: number;
  readonly departures: number;
};

const SCHEMA = `
CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE routes (id INTEGER PRIMARY KEY, short_name TEXT NOT NULL, long_name TEXT NOT NULL, mode TEXT NOT NULL);
CREATE TABLE stops (id INTEGER PRIMARY KEY, code TEXT NOT NULL, platform TEXT);
CREATE TABLE stop_codes (code TEXT PRIMARY KEY, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, routes TEXT NOT NULL);
CREATE TABLE trips (id INTEGER PRIMARY KEY, route INTEGER NOT NULL, service TEXT NOT NULL, headsign TEXT NOT NULL);
CREATE TABLE calendar (service TEXT NOT NULL, days INTEGER NOT NULL, start_date INTEGER NOT NULL, end_date INTEGER NOT NULL);
CREATE TABLE calendar_dates (service TEXT NOT NULL, date INTEGER NOT NULL, added INTEGER NOT NULL);
-- Boardable departures only: rows with pickup_type=1 are dropped at import.
-- secs counts from the GTFS service-day origin (noon minus 12h) and may exceed 24h.
CREATE TABLE departures (stop INTEGER NOT NULL, secs INTEGER NOT NULL, trip INTEGER NOT NULL, headsign TEXT);
`;

const INDEXES = `
CREATE INDEX departures_by_stop_time ON departures (stop, secs);
CREATE INDEX stops_by_code ON stops (code);
CREATE INDEX calendar_dates_by_date ON calendar_dates (date);
`;

/**
 * Builds the schedule database at `outPath`. Writes to a temp file next to it and renames
 * over the old database, so a crash leaves the previous database intact and a rerun converges.
 */
export async function importGtfs(source: GtfsSource, outPath: string): Promise<ImportSummary> {
  removeStaleTempFiles(outPath);
  const tempPath = `${outPath}.tmp-${process.pid}`;
  const db = new DatabaseSync(tempPath);
  try {
    db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;');
    db.exec(SCHEMA);
    const summary = await load(db, source);
    db.exec(INDEXES);
    attachRoutesToStopCodes(db);
    db.exec('ANALYZE;');
    db.close();
    renameSync(tempPath, outPath);
    return summary;
  } catch (error) {
    if (db.isOpen) db.close();
    rmSync(tempPath, { force: true });
    throw error;
  }
}

function removeStaleTempFiles(outPath: string): void {
  const dir = dirname(outPath);
  if (!existsSync(dir)) return;
  const prefix = `${basename(outPath)}.tmp-`;
  for (const name of readdirSync(dir)) {
    if (name.startsWith(prefix)) rmSync(join(dir, name), { force: true });
  }
}

async function load(db: DatabaseSync, source: GtfsSource): Promise<ImportSummary> {
  const timezone = await readTimezone(source);
  const routeIds = await loadRoutes(db, source);
  const stopIds = await loadStops(db, source);
  const calendarRange = await loadCalendar(db, source);
  const feedRange = (await readFeedRange(source)) ?? calendarRange;
  const tripIds = await loadTrips(db, source, routeIds);
  const departures = await loadDepartures(db, source, stopIds, tripIds);

  const setMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
  setMeta.run('timezone', timezone);
  setMeta.run('feed_start', String(feedRange.start));
  setMeta.run('feed_end', String(feedRange.end));

  const stopCodes = db.prepare('SELECT count(*) AS n FROM stop_codes').get()?.['n'];
  return {
    feedStart: feedRange.start,
    feedEnd: feedRange.end,
    timezone,
    stopCodes: typeof stopCodes === 'number' ? stopCodes : 0,
    trips: tripIds.size,
    departures,
  };
}

type Row = { get(column: string): string };

async function* readRows(source: GtfsSource, fileName: string, required: readonly string[]): AsyncGenerator<Row> {
  const stream = await source.open(fileName);
  if (!stream) throw new Error(`GTFS feed has no ${fileName}`);
  const parser = stream.pipe(parse({ bom: true, skip_empty_lines: true, relax_column_count: true }));
  let index: Map<string, number> | null = null;
  for await (const record of parser) {
    const cells: unknown = record;
    if (!Array.isArray(cells)) throw new Error(`${fileName}: unreadable CSV record`);
    const values = cells.map(String);
    if (!index) {
      index = new Map(values.map((name, i) => [name.trim(), i]));
      const missing = required.filter((column) => !index?.has(column));
      if (missing.length > 0) throw new Error(`${fileName} is missing columns: ${missing.join(', ')}`);
      continue;
    }
    const columns = index;
    yield { get: (column) => values[columns.get(column) ?? -1]?.trim() ?? '' };
  }
}

async function readTimezone(source: GtfsSource): Promise<string> {
  for await (const row of readRows(source, 'agency.txt', ['agency_timezone'])) {
    return row.get('agency_timezone');
  }
  throw new Error('agency.txt has no rows');
}

type DateRange = { start: number; end: number };

async function readFeedRange(source: GtfsSource): Promise<DateRange | null> {
  if (!(await hasFile(source, 'feed_info.txt'))) return null;
  for await (const row of readRows(source, 'feed_info.txt', [])) {
    const start = Number(row.get('feed_start_date'));
    const end = Number(row.get('feed_end_date'));
    if (start > 0 && end > 0) return { start, end };
  }
  return null;
}

async function hasFile(source: GtfsSource, fileName: string): Promise<boolean> {
  const stream = await source.open(fileName);
  stream?.destroy();
  return stream !== null;
}

function modeOf(routeType: string): string {
  if (routeType === '0') return 'o-train';
  if (routeType === '3') return 'bus';
  return 'other';
}

async function loadRoutes(db: DatabaseSync, source: GtfsSource): Promise<Map<string, number>> {
  const insert = db.prepare('INSERT INTO routes (id, short_name, long_name, mode) VALUES (?, ?, ?, ?)');
  const ids = new Map<string, number>();
  db.exec('BEGIN');
  for await (const row of readRows(source, 'routes.txt', ['route_id', 'route_type'])) {
    const id = ids.size + 1;
    ids.set(row.get('route_id'), id);
    const shortName = row.get('route_short_name') || row.get('route_long_name');
    insert.run(id, shortName, row.get('route_long_name'), modeOf(row.get('route_type')));
  }
  db.exec('COMMIT');
  return ids;
}

type RawStop = {
  id: string;
  code: string;
  name: string;
  lat: number;
  lon: number;
  locationType: string;
  parent: string;
  platform: string;
};

/** Loads boardable stops that carry a rider-facing 4-digit code, and one stop_codes row per code. */
async function loadStops(db: DatabaseSync, source: GtfsSource): Promise<Map<string, number>> {
  const all: RawStop[] = [];
  const required = ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'];
  for await (const row of readRows(source, 'stops.txt', required)) {
    all.push({
      id: row.get('stop_id'),
      code: row.get('stop_code'),
      name: row.get('stop_name'),
      lat: Number(row.get('stop_lat')),
      lon: Number(row.get('stop_lon')),
      locationType: row.get('location_type'),
      parent: row.get('parent_station'),
      platform: row.get('platform_code'),
    });
  }
  const stations = new Map(all.filter((stop) => stop.locationType === '1').map((stop) => [stop.id, stop]));
  const byCode = new Map<string, RawStop[]>();
  for (const stop of all) {
    const boardable = stop.locationType === '' || stop.locationType === '0';
    if (!boardable || !isStopCode(stop.code)) continue;
    byCode.set(stop.code, [...(byCode.get(stop.code) ?? []), stop]);
  }

  const insertStop = db.prepare('INSERT INTO stops (id, code, platform) VALUES (?, ?, ?)');
  const insertCode = db.prepare('INSERT INTO stop_codes (code, name, lat, lon, routes) VALUES (?, ?, ?, ?, ?)');
  const ids = new Map<string, number>();
  db.exec('BEGIN');
  for (const [code, stops] of byCode) {
    for (const stop of stops) {
      const id = ids.size + 1;
      ids.set(stop.id, id);
      insertStop.run(id, code, stop.platform || null);
    }
    const station = stops.map((stop) => stations.get(stop.parent)).find((found) => found !== undefined);
    const place = station ?? {
      name: stops[0]?.name ?? code,
      lat: average(stops.map((stop) => stop.lat)),
      lon: average(stops.map((stop) => stop.lon)),
    };
    insertCode.run(code, place.name, place.lat, place.lon, '[]');
  }
  db.exec('COMMIT');
  return ids;
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

const WEEKDAY_COLUMNS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

async function loadCalendar(db: DatabaseSync, source: GtfsSource): Promise<DateRange> {
  const range = { start: Number.POSITIVE_INFINITY, end: 0 };
  const widen = (date: number) => {
    range.start = Math.min(range.start, date);
    range.end = Math.max(range.end, date);
  };
  db.exec('BEGIN');
  if (await hasFile(source, 'calendar.txt')) {
    const insert = db.prepare('INSERT INTO calendar (service, days, start_date, end_date) VALUES (?, ?, ?, ?)');
    for await (const row of readRows(source, 'calendar.txt', ['service_id', ...WEEKDAY_COLUMNS, 'start_date', 'end_date'])) {
      // Bit i set = runs on ISO weekday i+1 (Monday = bit 0).
      const days = WEEKDAY_COLUMNS.reduce((mask, column, i) => (row.get(column) === '1' ? mask | (1 << i) : mask), 0);
      const start = Number(row.get('start_date'));
      const end = Number(row.get('end_date'));
      insert.run(row.get('service_id'), days, start, end);
      widen(start);
      widen(end);
    }
  }
  if (await hasFile(source, 'calendar_dates.txt')) {
    const insert = db.prepare('INSERT INTO calendar_dates (service, date, added) VALUES (?, ?, ?)');
    for await (const row of readRows(source, 'calendar_dates.txt', ['service_id', 'date', 'exception_type'])) {
      const date = Number(row.get('date'));
      insert.run(row.get('service_id'), date, row.get('exception_type') === '1' ? 1 : 0);
      widen(date);
    }
  }
  db.exec('COMMIT');
  if (range.end === 0) throw new Error('GTFS feed has neither calendar.txt nor calendar_dates.txt rows');
  return range;
}

async function loadTrips(db: DatabaseSync, source: GtfsSource, routeIds: Map<string, number>): Promise<Map<string, number>> {
  const insert = db.prepare('INSERT INTO trips (id, route, service, headsign) VALUES (?, ?, ?, ?)');
  const ids = new Map<string, number>();
  db.exec('BEGIN');
  for await (const row of readRows(source, 'trips.txt', ['route_id', 'service_id', 'trip_id'])) {
    const route = routeIds.get(row.get('route_id'));
    if (route === undefined) continue;
    const id = ids.size + 1;
    ids.set(row.get('trip_id'), id);
    insert.run(id, route, row.get('service_id'), row.get('trip_headsign'));
  }
  db.exec('COMMIT');
  return ids;
}

const GTFS_TIME = /^(\d+):(\d{2}):(\d{2})$/;

function gtfsSeconds(time: string): number | null {
  const match = GTFS_TIME.exec(time);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

async function loadDepartures(
  db: DatabaseSync,
  source: GtfsSource,
  stopIds: Map<string, number>,
  tripIds: Map<string, number>,
): Promise<number> {
  const insert = db.prepare('INSERT INTO departures (stop, secs, trip, headsign) VALUES (?, ?, ?, ?)');
  const required = ['trip_id', 'stop_id', 'departure_time'];
  let count = 0;
  db.exec('BEGIN');
  for await (const row of readRows(source, 'stop_times.txt', required)) {
    if (row.get('pickup_type') === '1') continue;
    const stop = stopIds.get(row.get('stop_id'));
    const trip = tripIds.get(row.get('trip_id'));
    const secs = gtfsSeconds(row.get('departure_time') || row.get('arrival_time'));
    if (stop === undefined || trip === undefined || secs === null) continue;
    insert.run(stop, secs, trip, row.get('stop_headsign') || null);
    count++;
  }
  db.exec('COMMIT');
  return count;
}

function attachRoutesToStopCodes(db: DatabaseSync): void {
  db.exec(`
    UPDATE stop_codes SET routes = (
      SELECT json_group_array(json_object('route', short_name, 'mode', mode)) FROM (
        SELECT DISTINCT r.short_name, r.mode
        FROM stops s
        JOIN departures d ON d.stop = s.id
        JOIN trips t ON t.id = d.trip
        JOIN routes r ON r.id = t.route
        WHERE s.code = stop_codes.code
        ORDER BY r.mode = 'bus', length(r.short_name), r.short_name
      )
    );
  `);
}
