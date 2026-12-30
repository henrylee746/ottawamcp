import { existsSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parse } from 'csv-parse';
import type { LatLon } from '../geo.ts';
import { AGENCIES, type Agency } from './agency.ts';
import { INDEXES, SCHEMA, SCHEMA_VERSION } from './schema.ts';
import { ACTIVE_SERVICES, serviceDateParams } from './service-day.ts';
import { encodeShape, stopsAlongShape } from './shape.ts';
import type { GtfsSource } from './sources.ts';
import { isStopCode } from './stop-code.ts';
import { readWheelchair, sharedWheelchair } from './wheelchair.ts';

export type ImportSummary = {
  readonly feedStart: number;
  readonly feedEnd: number;
  readonly timezone: string;
  readonly stopCodes: number;
  readonly trips: number;
  readonly departures: number;
};

const RESERVED_META_KEYS = new Set(['timezone', 'feed_start', 'feed_end']);

/** One agency's GTFS export. */
export type Feed = { readonly agency: Agency; readonly source: GtfsSource };

/**
 * Builds the schedule database at `outPath` from every feed, into one stop graph. The first feed's time zone is the
 * database's. Writes to a temp file next to it and renames over the old database, so a crash leaves the previous
 * database intact and a rerun converges.
 */
export async function importGtfs(
  feeds: readonly Feed[],
  outPath: string,
  extraMeta?: Readonly<Record<string, string>>,
): Promise<ImportSummary> {
  removeStaleTempFiles(outPath);
  const tempPath = `${outPath}.tmp-${process.pid}`;
  const db = new DatabaseSync(tempPath);
  try {
    db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF;');
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION};`);
    db.exec(SCHEMA);
    const summary = await load(db, feeds, extraMeta);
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

function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function removeStaleTempFiles(outPath: string): void {
  const dir = dirname(outPath);
  if (!existsSync(dir)) return;
  const prefix = `${basename(outPath)}.tmp-`;
  for (const name of readdirSync(dir)) {
    if (!name.startsWith(prefix)) continue;
    const suffix = name.slice(prefix.length);
    if (/^\d+$/.test(suffix) && isPidAlive(Number(suffix))) continue;
    rmSync(join(dir, name), { force: true });
  }
}

async function load(
  db: DatabaseSync,
  feeds: readonly Feed[],
  extraMeta?: Readonly<Record<string, string>>,
): Promise<ImportSummary> {
  const [first] = feeds;
  if (!first) throw new Error('No GTFS feed to import');
  const timezone = await readTimezone(first.source);
  const factor = tripFactorer(db);
  const feedRange = { start: Number.POSITIVE_INFINITY, end: 0 };
  let departures = 0;
  // Each feed's own ids only mean something within that feed, so its lookups end with it.
  for (const { agency, source } of feeds) {
    const { idPrefix, riderStopCodes } = AGENCIES[agency];
    const routeIds = await loadRoutes(db, source, agency);
    const stops = await loadStops(db, source, riderStopCodes);
    const calendarRange = await loadCalendar(db, source, idPrefix);
    const range = (await readFeedRange(source)) ?? calendarRange;
    feedRange.start = Math.min(feedRange.start, range.start);
    feedRange.end = Math.max(feedRange.end, range.end);
    const shapes = await loadShapes(db, source);
    const rawTrips = await readTrips(source, routeIds, shapes, idPrefix);
    departures += await loadStopTimes(db, source, stops, rawTrips, factor, idPrefix);
  }
  const trips = factor.trips();

  const setMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
  setMeta.run('timezone', timezone);
  setMeta.run('feed_start', String(feedRange.start));
  setMeta.run('feed_end', String(feedRange.end));
  for (const [key, value] of Object.entries(extraMeta ?? {})) {
    if (!RESERVED_META_KEYS.has(key)) setMeta.run(key, value);
  }

  const stopCodes = db.prepare('SELECT count(*) AS n FROM stop_codes').get()?.['n'];
  return {
    feedStart: feedRange.start,
    feedEnd: feedRange.end,
    timezone,
    stopCodes: typeof stopCodes === 'number' ? stopCodes : 0,
    trips,
    departures,
  };
}

type Row = { get(column: string): string };

async function* readRows(source: GtfsSource, fileName: string, required: readonly string[]): AsyncGenerator<Row> {
  const stream = await source.open(fileName);
  if (!stream) throw new Error(`GTFS feed has no ${fileName}`);
  const parser = stream.pipe(parse({ bom: true, skip_empty_lines: true, relax_column_count: true }));
  let index: Map<string, number> | null = null;
  try {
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
  } finally {
    stream.destroy();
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

/** The first unused id of `table`, so a later feed's rows follow an earlier one's. */
function nextId(db: DatabaseSync, table: 'routes' | 'stops' | 'shapes'): number {
  const max = db.prepare(`SELECT max(id) AS max FROM ${table}`).get()?.['max'];
  return (typeof max === 'number' ? max : 0) + 1;
}

async function loadRoutes(db: DatabaseSync, source: GtfsSource, agency: Agency): Promise<Map<string, number>> {
  const insert = db.prepare('INSERT INTO routes (id, agency, short_name, long_name, mode) VALUES (?, ?, ?, ?, ?)');
  const ids = new Map<string, number>();
  const first = nextId(db, 'routes');
  db.exec('BEGIN');
  for await (const row of readRows(source, 'routes.txt', ['route_id', 'route_type'])) {
    const id = first + ids.size;
    ids.set(row.get('route_id'), id);
    const shortName = row.get('route_short_name') || row.get('route_long_name');
    insert.run(id, agency, shortName, row.get('route_long_name'), modeOf(row.get('route_type')));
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
  wheelchair: number;
};

type LoadedStop = { id: number; point: LatLon };

/** Loads every boardable stop, and with `riderStopCodes` one stop_codes row per 4-digit code. */
async function loadStops(db: DatabaseSync, source: GtfsSource, riderStopCodes: boolean): Promise<Map<string, LoadedStop>> {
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
      wheelchair: readWheelchair(row.get('wheelchair_boarding')),
    });
  }
  const stations = new Map(all.filter((stop) => stop.locationType === '1').map((stop) => [stop.id, stop]));
  // GTFS: a platform that does not say inherits its station's value.
  const wheelchairOf = (stop: RawStop) => stop.wheelchair || (stations.get(stop.parent)?.wheelchair ?? 0);

  const insertStop = db.prepare('INSERT INTO stops (id, gtfs_id, code, name, platform, lat, lon, wheelchair) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const insertCode = db.prepare('INSERT INTO stop_codes (code, name, lat, lon, routes, wheelchair) VALUES (?, ?, ?, ?, ?, ?)');
  const loaded = new Map<string, LoadedStop>();
  const byCode = new Map<string, RawStop[]>();
  const first = nextId(db, 'stops');
  db.exec('BEGIN');
  for (const stop of all) {
    if (stop.locationType !== '' && stop.locationType !== '0') continue;
    const code = riderStopCodes && isStopCode(stop.code) ? stop.code : null;
    const id = first + loaded.size;
    loaded.set(stop.id, { id, point: { lat: stop.lat, lon: stop.lon } });
    insertStop.run(id, stop.id, code, stop.name, stop.platform || null, stop.lat, stop.lon, wheelchairOf(stop));
    if (code !== null) byCode.set(code, [...(byCode.get(code) ?? []), stop]);
  }
  for (const [code, stops] of byCode) {
    const station = stops.map((stop) => stations.get(stop.parent)).find((found) => found !== undefined);
    const place = station ?? {
      name: stops[0]?.name ?? code,
      lat: average(stops.map((stop) => stop.lat)),
      lon: average(stops.map((stop) => stop.lon)),
    };
    insertCode.run(code, place.name, place.lat, place.lon, '[]', sharedWheelchair(stops.map(wheelchairOf)));
  }
  db.exec('COMMIT');
  return loaded;
}

function average(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

const WEEKDAY_COLUMNS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

async function loadCalendar(db: DatabaseSync, source: GtfsSource, idPrefix: string): Promise<DateRange> {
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
      insert.run(idPrefix + row.get('service_id'), days, start, end);
      widen(start);
      widen(end);
    }
  }
  if (await hasFile(source, 'calendar_dates.txt')) {
    const insert = db.prepare('INSERT INTO calendar_dates (service, date, added) VALUES (?, ?, ?)');
    for await (const row of readRows(source, 'calendar_dates.txt', ['service_id', 'date', 'exception_type'])) {
      const date = Number(row.get('date'));
      insert.run(idPrefix + row.get('service_id'), date, row.get('exception_type') === '1' ? 1 : 0);
      widen(date);
    }
  }
  db.exec('COMMIT');
  if (range.end === 0) throw new Error('GTFS feed has neither calendar.txt nor calendar_dates.txt rows');
  return range;
}

export async function feedCalendarRunsOn(source: GtfsSource, date: Temporal.PlainDate): Promise<boolean> {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(SCHEMA);
    await loadCalendar(db, source, '');
    return db.prepare(`WITH ${ACTIVE_SERVICES} SELECT 1 FROM active LIMIT 1`).get(serviceDateParams(date)) !== undefined;
  } finally {
    db.close();
  }
}

type Shape = { id: number; points: LatLon[] };

async function loadShapes(db: DatabaseSync, source: GtfsSource): Promise<Map<string, Shape>> {
  const shapes = new Map<string, Shape>();
  if (!(await hasFile(source, 'shapes.txt'))) return shapes;
  const raw = new Map<string, (LatLon & { seq: number })[]>();
  for await (const row of readRows(source, 'shapes.txt', ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence'])) {
    const point = { seq: Number(row.get('shape_pt_sequence')), lat: Number(row.get('shape_pt_lat')), lon: Number(row.get('shape_pt_lon')) };
    const points = raw.get(row.get('shape_id'));
    if (points) points.push(point);
    else raw.set(row.get('shape_id'), [point]);
  }
  const insert = db.prepare('INSERT INTO shapes (id, points) VALUES (?, ?)');
  const first = nextId(db, 'shapes');
  db.exec('BEGIN');
  for (const [shapeId, points] of raw) {
    if (points.length < 2) continue;
    const shape = { id: first + shapes.size, points: points.sort((a, b) => a.seq - b.seq) };
    shapes.set(shapeId, shape);
    insert.run(shape.id, encodeShape(shape.points));
  }
  db.exec('COMMIT');
  return shapes;
}

type RawTrip = { route: number; service: string; headsign: string; shape: Shape | null; wheelchair: number };

async function readTrips(
  source: GtfsSource,
  routeIds: Map<string, number>,
  shapes: Map<string, Shape>,
  idPrefix: string,
): Promise<Map<string, RawTrip>> {
  const trips = new Map<string, RawTrip>();
  for await (const row of readRows(source, 'trips.txt', ['route_id', 'service_id', 'trip_id'])) {
    const route = routeIds.get(row.get('route_id'));
    if (route === undefined) continue;
    trips.set(row.get('trip_id'), {
      route,
      service: idPrefix + row.get('service_id'),
      headsign: row.get('trip_headsign'),
      shape: shapes.get(row.get('shape_id')) ?? null,
      wheelchair: readWheelchair(row.get('wheelchair_accessible')),
    });
  }
  return trips;
}

const GTFS_TIME = /^(\d+):(\d{2}):(\d{2})$/;

function gtfsSeconds(time: string): number | null {
  const match = GTFS_TIME.exec(time);
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

type RawStopTime = {
  seq: number;
  stop: LoadedStop;
  arrive: number;
  depart: number;
  canBoard: boolean;
  canAlight: boolean;
  headsign: string | null;
};

async function loadStopTimes(
  db: DatabaseSync,
  source: GtfsSource,
  stops: Map<string, LoadedStop>,
  rawTrips: Map<string, RawTrip>,
  factor: TripFactorer,
  idPrefix: string,
): Promise<number> {
  const done = new Set<string>();
  let departures = 0;
  let tripId: string | null = null;
  let stopTimes: RawStopTime[] = [];
  const finishTrip = () => {
    if (tripId === null) return;
    done.add(tripId);
    const trip = rawTrips.get(tripId);
    if (trip && stopTimes.length > 0) factor.add(idPrefix + tripId, trip, stopTimes.sort((a, b) => a.seq - b.seq));
    stopTimes = [];
  };

  db.exec('BEGIN');
  for await (const row of readRows(source, 'stop_times.txt', ['trip_id', 'stop_id', 'stop_sequence', 'departure_time'])) {
    if (row.get('trip_id') !== tripId) {
      finishTrip();
      tripId = row.get('trip_id');
      if (done.has(tripId)) throw new Error(`stop_times.txt is not grouped by trip: ${tripId} appears in two places`);
    }
    const stop = stops.get(row.get('stop_id'));
    const depart = gtfsSeconds(row.get('departure_time') || row.get('arrival_time'));
    if (stop === undefined || depart === null) continue;
    const canBoard = row.get('pickup_type') !== '1';
    if (canBoard && rawTrips.has(tripId)) departures++;
    stopTimes.push({
      seq: Number(row.get('stop_sequence')),
      stop,
      arrive: gtfsSeconds(row.get('arrival_time')) ?? depart,
      depart,
      canBoard,
      canAlight: row.get('drop_off_type') !== '1',
      headsign: row.get('stop_headsign') || null,
    });
  }
  finishTrip();
  db.exec('COMMIT');
  return departures;
}

type TripFactorer = ReturnType<typeof tripFactorer>;

/** Writes trips as pattern + timing + start, adding a pattern or timing only the first time it occurs. */
function tripFactorer(db: DatabaseSync) {
  const insertPattern = db.prepare('INSERT INTO patterns (id, shape) VALUES (?, ?)');
  const insertPatternStop = db.prepare(
    'INSERT INTO pattern_stops (pattern, seq, stop, can_board, can_alight, headsign, shape_metres, sequence) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const insertTiming = db.prepare('INSERT INTO timings (id, pattern) VALUES (?, ?)');
  const insertTimingStop = db.prepare('INSERT INTO timing_stops (timing, seq, arrive, depart) VALUES (?, ?, ?, ?)');
  const insertTrip = db.prepare(
    'INSERT INTO trips (id, gtfs_id, timing, service, start, route, headsign, wheelchair) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const patterns = new Map<string, number>();
  const timings = new Map<string, number>();
  let trips = 0;

  return {
    trips: () => trips,
    add(gtfsId: string, trip: RawTrip, stopTimes: readonly RawStopTime[]): void {
      const patternKey = JSON.stringify([
        trip.shape?.id,
        stopTimes.map((st) => [st.stop.id, st.canBoard, st.canAlight, st.headsign, st.seq]),
      ]);
      let pattern = patterns.get(patternKey);
      if (pattern === undefined) {
        pattern = patterns.size + 1;
        patterns.set(patternKey, pattern);
        insertPattern.run(pattern, trip.shape?.id ?? null);
        const along = trip.shape && stopsAlongShape(trip.shape.points, stopTimes.map((st) => st.stop.point));
        for (const [seq, st] of stopTimes.entries()) {
          insertPatternStop.run(pattern, seq, st.stop.id, Number(st.canBoard), Number(st.canAlight), st.headsign, along?.[seq] ?? null, st.seq);
        }
      }

      const start = stopTimes[0]?.depart ?? 0;
      const offsets = stopTimes.map((st) => [st.arrive - start, st.depart - start] as const);
      const timingKey = `${pattern}:${offsets.join(';')}`;
      let timing = timings.get(timingKey);
      if (timing === undefined) {
        timing = timings.size + 1;
        timings.set(timingKey, timing);
        insertTiming.run(timing, pattern);
        for (const [seq, [arrive, depart]] of offsets.entries()) insertTimingStop.run(timing, seq, arrive, depart);
      }
      insertTrip.run(++trips, gtfsId, timing, trip.service, start, trip.route, trip.headsign, trip.wheelchair);
    },
  };
}

function attachRoutesToStopCodes(db: DatabaseSync): void {
  db.exec(`
    CREATE TEMP TABLE pattern_routes AS
      SELECT DISTINCT tm.pattern, r.short_name, r.mode
      FROM trips t JOIN timings tm ON tm.id = t.timing JOIN routes r ON r.id = t.route;
    CREATE INDEX temp.pattern_routes_by_pattern ON pattern_routes (pattern);
    UPDATE stop_codes SET routes = (
      SELECT json_group_array(json_object('route', short_name, 'mode', mode)) FROM (
        SELECT DISTINCT pr.short_name, pr.mode
        FROM stops s
        JOIN pattern_stops ps ON ps.stop = s.id AND ps.can_board = 1
        JOIN pattern_routes pr ON pr.pattern = ps.pattern
        WHERE s.code = stop_codes.code
        ORDER BY pr.mode = 'bus', length(pr.short_name), pr.short_name
      )
    );
  `);
}
