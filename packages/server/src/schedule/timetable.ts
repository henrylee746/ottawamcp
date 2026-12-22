import type { DatabaseSync } from 'node:sqlite';
import { type LatLon, slicePath } from '../geo.ts';
import { predict } from '../live/predict.ts';
import type { LiveTrip, LiveTrips } from '../live/trip-updates.ts';
import { buildNetwork, type Network, type Pattern } from '../planner/network.ts';
import { createBiking, createWalking } from '../planner/walking.ts';
import type { Streets } from '../streets/streets.ts';
import { buildServiceDay, type DayTrip, type ServiceDay, type Timing } from '../planner/service-day.ts';
import type { Agency } from './agency.ts';
import type { Mode } from './mode.ts';
import { ACTIVE_SERVICES, serviceDateParams, serviceDayOrigin, toGtfsDate } from './service-day.ts';
import { decodeShape } from './shape.ts';
import type { StopCode } from './stop-code.ts';
import { type Wheelchair, wheelchairOf } from './wheelchair.ts';

/** A place a vehicle stops at. `name` is the rider-facing one shared by every platform of `code`. */
export type Platform = {
  readonly gtfsId: string;
  readonly code: StopCode | null;
  readonly name: string;
  readonly platform: string | null;
  readonly location: LatLon;
  readonly wheelchair: Wheelchair;
};

/** The whole timetable in the shape trip planning needs, read from the schedule database. */
export type Timetable = {
  readonly network: Network;
  /** Every route, by the row id a `DayTrip` gives. */
  readonly routes: ReadonlyMap<number, Pick<TripInfo, 'agency' | 'route' | 'mode'>>;
  /** The trips of a date. With `live`, cancelled ones are left out and the others run at their predicted times. */
  serviceDay(date: Temporal.PlainDate, live: LiveTrips | null): ServiceDay;
  platform(stop: number): Platform;
  platformsOf(code: StopCode): LatLon[];
  trip(id: number): TripInfo;
  /** The headsign shown from `position` on, when it differs from the trip's own. */
  headsignAt(pattern: number, position: number): string | null;
  /** The streets or tracks a pattern follows between two of its stop positions. */
  path(pattern: number, from: number, to: number): LatLon[];
};

export type TripInfo = {
  readonly gtfs_id: string;
  readonly agency: Agency;
  readonly route: string;
  readonly mode: Mode;
  readonly headsign: string;
  readonly wheelchair: Wheelchair;
};

type TripRow = Omit<TripInfo, 'wheelchair'> & { wheelchair: number };
type RouteRow = Pick<TripInfo, 'agency' | 'route' | 'mode'> & { id: number };
type PlatformRow = {
  id: number;
  gtfs_id: string;
  code: StopCode | null;
  name: string;
  platform: string | null;
  lat: number;
  lon: number;
  wheelchair: number;
};
type PathStopRow = { stop: number; shape_metres: number | null };

type ScheduledDay = { readonly trips: readonly DayTrip[]; readonly day: ServiceDay };

/** Two requests a day apart need four service days. */
const CACHED_DAYS = 5;

export function readTimetable(db: DatabaseSync, timeZone: string, streets: Streets | null, bikeStreets: Streets | null = null): Timetable {
  const platforms = new Map<number, Platform>();
  const platformsByCode = new Map<StopCode, LatLon[]>();
  const platformRows = db.prepare(`
    SELECT s.id, s.gtfs_id, s.code, coalesce(c.name, s.name) AS name, s.platform, s.lat, s.lon, s.wheelchair
    FROM stops s LEFT JOIN stop_codes c ON c.code = s.code
  `);
  for (const row of platformRows.iterate() as IterableIterator<PlatformRow>) {
    const location = { lat: row.lat, lon: row.lon };
    platforms.set(row.id, {
      gtfsId: row.gtfs_id,
      code: row.code,
      name: row.name,
      platform: row.platform,
      location,
      wheelchair: wheelchairOf(row.wheelchair),
    });
    if (row.code !== null) {
      let list = platformsByCode.get(row.code);
      if (!list) platformsByCode.set(row.code, (list = []));
      list.push(location);
    }
  }
  const platform = (stop: number): Platform => {
    const found = platforms.get(stop);
    if (!found) throw new Error(`schedule database has no stop ${stop}`);
    return found;
  };

  const network = buildNetwork(platforms, readPatterns(db), createWalking(streets), createBiking(bikeStreets));
  const timings = readTimings(db);
  const routeRows = db.prepare('SELECT id, agency, short_name AS route, mode FROM routes').all() as RouteRow[];
  const routes = new Map(routeRows.map(({ id, ...route }) => [id, route]));

  const tripsOn = db.prepare(`
    WITH ${ACTIVE_SERVICES}
    SELECT t.id, t.route, t.timing, t.start, r.mode FROM trips t JOIN routes r ON r.id = t.route WHERE t.service IN (SELECT service FROM active)
  `);
  tripsOn.setReturnArrays(true);
  function readServiceDay(date: Temporal.PlainDate): ScheduledDay {
    const origin = serviceDayOrigin(date, timeZone).epochMilliseconds / 1000;
    const trips: DayTrip[] = [];
    for (const row of tripsOn.iterate(serviceDateParams(date)) as IterableIterator<[number, number, number, number, Mode]>) {
      const [id, route, timingId, start, mode] = row;
      const timing = timings.get(timingId);
      if (!timing) throw new Error(`schedule database has no timing ${timingId}`);
      trips.push({ id, route, date: toGtfsDate(date), mode, start: origin + start, timing, live: null });
    }
    return { trips, day: buildServiceDay(network, trips) };
  }
  const days = new Map<number, ScheduledDay>();

  const tripsByGtfsId = db.prepare('SELECT id FROM trips WHERE gtfs_id = ?');
  function applyLive({ trips, day }: ScheduledDay, date: number, live: LiveTrips): ServiceDay {
    const updates = new Map<number, LiveTrip>();
    const undated = new Map<number, LiveTrip>();
    for (const [gtfsId, update] of live.byDate.get(date) ?? []) {
      const id = tripsByGtfsId.get(gtfsId)?.['id'];
      if (typeof id === 'number') updates.set(id, update);
    }
    for (const [gtfsId, update] of live.byDate.get(0) ?? []) {
      const id = tripsByGtfsId.get(gtfsId)?.['id'];
      if (typeof id === 'number') undated.set(id, update);
    }
    if (updates.size === 0 && undated.size === 0) return day;
    const running: DayTrip[] = [];
    for (const trip of trips) {
      let update = updates.get(trip.id);
      if (!update) {
        const candidate = undated.get(trip.id);
        if (candidate) {
          const feedAt = candidate.kind === 'running' ? (candidate.feedAt ?? live.at) : live.at;
          const firstOffset = trip.timing.depart[0] ?? 0;
          const lastOffset = trip.timing.depart[trip.timing.depart.length - 1] ?? 0;
          const midpoint = trip.start + (firstOffset + lastOffset) / 2;
          if (Math.abs(feedAt - midpoint) < 12 * 3600) update = candidate;
        }
      }
      if (update?.kind === 'cancelled') continue;
      const { start, timing } = trip;
      const at = (seconds: Int32Array) => Float64Array.from(seconds, (offset) => start + offset);
      const calls = () => {
        const pattern = network.patterns.get(timing.pattern)!;
        const stopId = update?.byStop ? Array.from(pattern.stops, (stop) => platform(stop).gtfsId) : undefined;
        return { sequence: pattern.sequence, ...(stopId && { stopId }), arrive: at(timing.arrive), depart: at(timing.depart) };
      };
      running.push(update ? { ...trip, live: predict(calls(), update, update.feedAt ?? live.at) } : trip);
    }
    if (running.length === trips.length && running.every((trip, i) => trip === trips[i])) return day;
    return buildServiceDay(network, running);
  }
  const liveDays = new WeakMap<LiveTrips, Map<number, ServiceDay>>();

  const tripQuery = db.prepare(
    'SELECT t.gtfs_id, r.agency, r.short_name AS route, r.mode, t.headsign, t.wheelchair FROM trips t JOIN routes r ON r.id = t.route WHERE t.id = ?',
  );
  const headsignQuery = db.prepare('SELECT headsign FROM pattern_stops WHERE pattern = ? AND seq = ?');
  const pathStopsQuery = db.prepare('SELECT stop, shape_metres FROM pattern_stops WHERE pattern = ? ORDER BY seq');
  const shapeQuery = db.prepare('SELECT s.points FROM patterns p JOIN shapes s ON s.id = p.shape WHERE p.id = ?');

  return {
    network,
    routes,
    serviceDay(date, live) {
      const key = toGtfsDate(date);
      const scheduled = days.get(key) ?? readServiceDay(date);
      // Re-adding keeps the map ordered from least to most recently used.
      days.delete(key);
      days.set(key, scheduled);
      for (const oldest of days.keys()) {
        if (days.size <= CACHED_DAYS) break;
        days.delete(oldest);
      }
      if (!live) return scheduled.day;
      const known = liveDays.get(live) ?? new Map<number, ServiceDay>();
      liveDays.set(live, known);
      const day = known.get(key) ?? applyLive(scheduled, key, live);
      known.set(key, day);
      return day;
    },
    platform,
    platformsOf: (code) => [...(platformsByCode.get(code) ?? [])],
    trip(id) {
      const row = tripQuery.get(id) as TripRow | undefined;
      if (!row) throw new Error(`schedule database has no trip ${id}`);
      return { ...row, wheelchair: wheelchairOf(row.wheelchair) };
    },
    headsignAt: (pattern, position) => (headsignQuery.get(pattern, position) as { headsign: string | null }).headsign,
    path(pattern, from, to) {
      const stops = pathStopsQuery.all(pattern) as PathStopRow[];
      const shape = shapeQuery.get(pattern) as { points: Uint8Array } | undefined;
      const start = stops[from]?.shape_metres ?? null;
      const end = stops[to]?.shape_metres ?? null;
      // Shapes are optional in GTFS. Without one, the stops themselves are the best known path.
      if (!shape || start === null || end === null) return stops.slice(from, to + 1).map(({ stop }) => platform(stop).location);
      return slicePath(decodeShape(shape.points), start, end);
    },
  };
}

function* integerRows(rows: Iterable<unknown>): Generator<number[]> {
  for (const row of rows) {
    if (!Array.isArray(row) || !row.every((cell) => typeof cell === 'number')) throw new Error('schedule database row is not all numbers');
    yield row;
  }
}

function readPatterns(db: DatabaseSync): Map<number, Pattern> {
  const query = db.prepare('SELECT pattern, stop, can_board, can_alight, sequence FROM pattern_stops ORDER BY pattern, seq');
  query.setReturnArrays(true);
  const patterns = new Map<number, Pattern>();
  for (const [id, rows] of grouped(integerRows(query.all()))) {
    patterns.set(id, {
      id,
      stops: Int32Array.from(rows, (row) => row[1]!),
      canBoard: Uint8Array.from(rows, (row) => row[2]!),
      canAlight: Uint8Array.from(rows, (row) => row[3]!),
      sequence: Int32Array.from(rows, (row) => row[4]!),
    });
  }
  return patterns;
}

function readTimings(db: DatabaseSync): Map<number, Timing> {
  const query = db.prepare(`
    SELECT ts.timing, tm.pattern, ts.arrive, ts.depart
    FROM timing_stops ts JOIN timings tm ON tm.id = ts.timing ORDER BY ts.timing, ts.seq
  `);
  query.setReturnArrays(true);
  const timings = new Map<number, Timing>();
  for (const [id, rows] of grouped(integerRows(query.all()))) {
    timings.set(id, { pattern: rows[0]![1]!, arrive: Int32Array.from(rows, (row) => row[2]!), depart: Int32Array.from(rows, (row) => row[3]!) });
  }
  return timings;
}

/** Groups consecutive rows that share their first column. */
function* grouped(rows: Iterable<number[]>): Generator<[number, number[][]]> {
  let group: number[][] = [];
  for (const row of rows) {
    if (group.length > 0 && group[0]![0] !== row[0]) {
      yield [group[0]![0]!, group];
      group = [];
    }
    group.push(row);
  }
  if (group.length > 0) yield [group[0]![0]!, group];
}
