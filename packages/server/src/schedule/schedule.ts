import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import { type LatLon, slicePath } from '../geo.ts';
import { getOrSet } from '../get-or-set.ts';
import type { Calls } from '../live/predict.ts';
import type { Agency } from './agency.ts';
import { type Mode, ModeSchema } from './mode.ts';
import { SCHEMA_VERSION } from './schema.ts';
import { ACTIVE_SERVICES, fromGtfsDate, serviceDateParams, toGtfsDate } from './service-day.ts';
import type { DayType } from '../reliability/history.ts';
import { decodeShape } from './shape.ts';
import type { StopCode } from './stop-code.ts';
import type { Streets } from '../streets/streets.ts';
import { readTimetable, type Timetable } from './timetable.ts';
import { type Wheelchair, wheelchairOf } from './wheelchair.ts';

export const RouteRefSchema = z.object({ route: z.string(), mode: ModeSchema });
export type RouteRef = z.infer<typeof RouteRefSchema>;

export type StopSummary = {
  readonly code: StopCode;
  readonly name: string;
  readonly location: LatLon;
  readonly routes: readonly RouteRef[];
  readonly wheelchair: Wheelchair;
};

/** One route as the timetable names it. `headsigns` are the destinations its trips display. */
export type RouteSummary = {
  readonly route: string;
  readonly agency: Agency;
  readonly mode: Mode;
  readonly name: string;
  readonly headsigns: readonly string[];
};

/** A scheduled departure, `secs` after the start of its service day (may exceed 24h). */
export type ScheduledDeparture = {
  readonly secs: number;
  readonly route: string;
  readonly mode: Mode;
  readonly headsign: string;
  readonly platform: string | null;
  readonly trip: ScheduledTrip;
  /** Which of the trip's calls this is. */
  readonly position: number;
};

/** A stop at one end of a trip, by its rider-facing name. `code` is null for an STO stop and for one without a 4-digit code. */
export type TripEnd = { readonly name: string; readonly code: StopCode | null };

/** A trip of one service day. It leaves `from` `secs` after the start of the service day and ends at `to`. */
export type RouteTrip = { readonly secs: number; readonly pattern: number; readonly headsign: string; readonly from: TripEnd; readonly to: TripEnd };
/** What tells one direction of a route from another. */
export type TripDirection = Pick<RouteTrip, 'headsign' | 'from' | 'to'>;

/** Ordered stops and polyline path of one timetable pattern. */
export type PatternMap = {
  readonly path: readonly LatLon[];
  readonly stops: readonly { readonly name: string; readonly code: StopCode | null; readonly location: LatLon }[];
};

/** `gtfsId` is the trip's id in live data. `timing` and `start` identify its times in this database. */
export type ScheduledTrip = { readonly gtfsId: string; readonly timing: number; readonly start: number };

/** One trip's calls by stop sequence, in seconds after the start of the service day. `stop` is the stop's rider-facing code, null when it has none. */
export type TripTimes = {
  readonly route: string;
  readonly agency: Agency;
  readonly mode: Mode;
  readonly calls: ReadonlyMap<number, { readonly stop: StopCode | null; readonly stopId?: string | undefined; readonly arrive: number; readonly depart: number }>;
  /** When the trip leaves its first stop. */
  readonly start: number;
};

/** When and where a trip starts and ends. `start` and `end` are seconds after the start of its service day. */
export type TripEnds = {
  readonly route: string;
  readonly agency: Agency;
  readonly mode: Mode;
  readonly start: number;
  readonly end: number;
  readonly first: LatLon;
  readonly last: LatLon;
};

/** Decoded trip polyline and distance along it (in metres) for each GTFS stop_sequence. */
export type TripShape = {
  readonly points: readonly LatLon[];
  readonly stopMetres: ReadonlyMap<number, number>;
};

export type Schedule = {
  readonly timezone: string;
  readonly feedStart: Temporal.PlainDate;
  readonly feedEnd: Temporal.PlainDate;
  readonly stops: readonly StopSummary[];
  /** Every route in the timetable, one entry per agency, number and name, in route number order. */
  readonly routes: readonly RouteSummary[];
  stop(code: StopCode): StopSummary | undefined;
  /** Departures of one service day at every platform of `code`, from `fromSecs` up to but not at `toSecs`, earliest first. */
  departures(query: {
    code: StopCode;
    serviceDate: Temporal.PlainDate;
    fromSecs: number;
    toSecs?: number;
    limit: number;
    route: string | null;
  }): ScheduledDeparture[];
  /** Every trip of route number `route` of `agency` on one service day, earliest first. */
  routeTrips(query: { route: string; agency: Agency; serviceDate: Temporal.PlainDate }): RouteTrip[];
  /** Every call of a trip, in seconds after the start of its service day. */
  calls(trip: ScheduledTrip): Calls;
  /** A trip by its id in live data, or null when the timetable does not have it. */
  tripTimes(gtfsId: string): TripTimes | null;
  /** A trip's first and last call by its id in live data, or null when the timetable does not have it. */
  tripEnds(gtfsId: string): TripEnds | null;
  /** The trip's shape and stop distances along it, or null when the timetable has no shape for it. */
  tripShape(gtfsId: string): TripShape | null;
  /** The ordered stops and path (from shape when present, else stop-to-stop) of a timetable pattern. */
  patternMap(pattern: number): PatternMap;
  /** How many trips of `route` run on `serviceDate` for `agency` (default OC Transpo), optionally at one stop and hour. */
  scheduledTrips(query: {
    route: string;
    agency?: Agency | undefined;
    stop: string | null;
    serviceDate: Temporal.PlainDate;
    hour: number | null;
  }): number;
  /** What `scheduledTrips` gives for each hour of `serviceDate`, by hour. An hour with no trip is absent. */
  scheduledTripsByHour(query: { route: string; agency?: Agency | undefined; stop: string | null; serviceDate: Temporal.PlainDate }): ReadonlyMap<number, number>;
  /** Day type the bus timetable actually runs on `serviceDate` for `agency` (default OC Transpo), or null when the timetable cannot tell. */
  dayType(serviceDate: Temporal.PlainDate, agency?: Agency): DayType | null;
  /** The platform of each stop with `code`, by its stop id in live data. */
  platforms(code: StopCode): ReadonlyMap<string, string | null>;
  /** The direction of a trip by its id in live data, or null when the timetable does not have it. */
  tripDirection(gtfsId: string): TripDirection | null;
  /** Every direction of a route on any day, with the stops' ids of one of its patterns in order. A direction repeats for each of its patterns. */
  routeDirections(agency: Agency, route: string): readonly (TripDirection & { readonly stops: readonly string[] })[];
  /** The headsign of a trip by its id in live data, or null when the timetable does not have it. */
  headsign(gtfsId: string): string | null;
  /** The name of a stop by its id in live data, scoped by agency when given, or null when the timetable does not have it. */
  stopName(gtfsId: string, agency?: Agency): string | null;
  /** The day the timetable was imported, as YYYY-MM-DD, or null when that was not recorded. */
  importedOn(): string | null;
  /** The timetable for trip planning. Read from the database on first use, which takes a moment. */
  timetable(): Timetable;
  close(): void;
};

type MetaRow = { key: string; value: string };
type StopCodeRow = { code: StopCode; name: string; lat: number; lon: number; routes: string; wheelchair: number };
type DepartureRow = {
  secs: number;
  route: string;
  mode: Mode;
  headsign: string;
  platform: string | null;
  gtfs_id: string;
  timing: number;
  start: number;
  position: number;
};
type RouteTripRow = { secs: number; pattern: number; headsign: string; from_name: string; from_code: StopCode | null; to_name: string; to_code: StopCode | null };
type PatternStopMapRow = { name: string; code: StopCode | null; lat: number; lon: number; shape_metres: number | null };
type RouteRow = { id: number; agency: Agency; route: string; mode: Mode; name: string };
type RouteHeadsignRow = { route: number; headsign: string };
type PlatformRow = { gtfs_id: string; platform: string | null };
type CallRow = { sequence: number; arrive: number; depart: number };
type TripCallRow = CallRow & { route: string; agency: Agency; mode: Mode; code: StopCode | null; stop_id: string };
type TripEndRow = { route: string; agency: Agency; mode: Mode; arrive: number; depart: number; lat: number; lon: number };
type DirectionRow = Omit<RouteTripRow, 'secs'>;
type TripShapeRow = { shape: number | null; sequence: number; shape_metres: number };
type HourCountRow = { hour: number; n: number };
type DayTypeRow = { days: number | null; trips: number };

const DEPARTURES_SQL = `
WITH ${ACTIVE_SERVICES}
SELECT t.start + ts.depart AS secs, r.short_name AS route, r.mode, coalesce(ps.headsign, t.headsign) AS headsign, s.platform,
  t.gtfs_id, t.timing, t.start, ps.seq AS position
FROM stops s
JOIN pattern_stops ps ON ps.stop = s.id AND ps.can_board = 1
JOIN timings tm ON tm.pattern = ps.pattern
JOIN timing_stops ts ON ts.timing = tm.id AND ts.seq = ps.seq
JOIN trips t ON t.timing = tm.id AND t.service IN (SELECT service FROM active) AND t.start >= :fromSecs - ts.depart
JOIN routes r ON r.id = t.route
WHERE s.code = :code
  AND t.start + ts.depart < :toSecs
  AND (:route IS NULL OR r.short_name = :route)
ORDER BY secs
LIMIT :limit
`;

const END_COLUMNS = 'coalesce(cf.name, sf.name) AS from_name, sf.code AS from_code, coalesce(cl.name, sl.name) AS to_name, sl.code AS to_code';

/** Joins the stops at the two ends of `pattern`. `last` is SQL for the `seq` of its last stop. */
const endJoins = (pattern: string, last: string) => `
  JOIN pattern_stops pf ON pf.pattern = ${pattern} AND pf.seq = 0
  JOIN stops sf ON sf.id = pf.stop
  LEFT JOIN stop_codes cf ON cf.code = sf.code
  JOIN pattern_stops pl ON pl.pattern = ${pattern} AND pl.seq = ${last}
  JOIN stops sl ON sl.id = pl.stop
  LEFT JOIN stop_codes cl ON cl.code = sl.code`;

/** The directions of the trips that match `where`, named as `ROUTE_TRIPS_SQL` names them, whatever day they run. */
const directionsSql = (where: string) => `
SELECT DISTINCT tm.pattern, coalesce(pf.headsign, t.headsign) AS headsign, ${END_COLUMNS}
FROM trips t
JOIN routes r ON r.id = t.route
JOIN timings tm ON tm.id = t.timing
${endJoins('tm.pattern', '(SELECT max(seq) FROM pattern_stops WHERE pattern = tm.pattern)')}
WHERE ${where}
`;

/** Trips start at their first stop, so `trips.start` is when they leave it. Each pattern's two ends are read once. */
const ROUTE_TRIPS_SQL = `
WITH ${ACTIVE_SERVICES},
day AS MATERIALIZED (
  SELECT t.start AS secs, t.headsign, tm.pattern
  FROM routes r
  JOIN trips t ON t.route = r.id AND t.service IN (SELECT service FROM active)
  JOIN timings tm ON tm.id = t.timing
  WHERE r.agency = :agency AND r.short_name = :route
),
ends AS MATERIALIZED (
  SELECT p.pattern, pf.headsign, ${END_COLUMNS}
  FROM (SELECT pattern, max(seq) AS last FROM pattern_stops WHERE pattern IN (SELECT pattern FROM day) GROUP BY pattern) p
  ${endJoins('p.pattern', 'p.last')}
)
SELECT day.secs, day.pattern, coalesce(ends.headsign, day.headsign) AS headsign, ends.from_name, ends.from_code, ends.to_name, ends.to_code
FROM day JOIN ends ON ends.pattern = day.pattern
ORDER BY day.secs
`;

/** Orders route numbers as riders count them, so 7 comes before 61. */
export const numberOrder = new Intl.Collator('en', { numeric: true });

/**
 * The timetable lists a route once for each of its route ids, often with the same name. They are one route to a rider,
 * so they merge on agency, number and name.
 */
function readRoutes(db: DatabaseSync): RouteSummary[] {
  const merged = new Map<string, { summary: Omit<RouteSummary, 'headsigns'>; headsigns: Set<string> }>();
  const keyOfId = new Map<number, string>();
  for (const row of db.prepare('SELECT id, agency, short_name AS route, mode, long_name AS name FROM routes').all() as RouteRow[]) {
    const { id, ...summary } = row;
    const key = `${summary.agency}\0${summary.route}\0${summary.name}`;
    keyOfId.set(id, key);
    if (!merged.has(key)) merged.set(key, { summary, headsigns: new Set() });
  }
  for (const { route, headsign } of db.prepare('SELECT DISTINCT route, headsign FROM trips').all() as RouteHeadsignRow[]) {
    const key = keyOfId.get(route);
    if (key !== undefined && headsign !== '') merged.get(key)?.headsigns.add(headsign);
  }
  return [...merged.values()]
    .map(({ summary, headsigns }) => ({ ...summary, headsigns: [...headsigns].sort() }))
    .sort((a, b) => numberOrder.compare(a.route, b.route) || a.agency.localeCompare(b.agency) || a.name.localeCompare(b.name));
}

/**
 * Opens the database built by `bun run build:gtfs`, or returns null when it does not exist. Throws when its format is old.
 * `streets` is asked for when the first trip is planned. Without streets, walks are estimated.
 */
export function openSchedule(path: string, streets: () => Streets | null = () => null, bikeStreets: () => Streets | null = () => null): Schedule | null {
  if (!existsSync(path)) return null;
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (db.prepare('PRAGMA user_version').get()?.['user_version'] !== SCHEMA_VERSION) {
      throw new ToolError(
        'OUTDATED_DATABASE',
        `The schedule database at ${path} was built by another version of ottawamcp. Rebuild with \`bun run build:gtfs\`, then retry.`,
        `La base de données de l’horaire à ${path} a été créée par une autre version d’ottawamcp. Reconstruisez-la avec \`bun run build:gtfs\`, puis réessayez.`,
      );
    }
  const meta = new Map(
    (db.prepare('SELECT key, value FROM meta').all() as MetaRow[]).map(({ key, value }) => [key, value] as const),
  );
  const metaValue = (key: string): string => {
    const value = meta.get(key);
    if (value === undefined) throw new Error(`Schedule database ${path} has no ${key}; rebuild it with bun run build:gtfs`);
    return value;
  };

  const stops: StopSummary[] = (
    db.prepare('SELECT code, name, lat, lon, routes, wheelchair FROM stop_codes ORDER BY code').all() as StopCodeRow[]
  ).map(({ code, name, lat, lon, routes, wheelchair }) => ({
    code,
    name,
    location: { lat, lon },
    routes: JSON.parse(routes) as RouteRef[],
    wheelchair: wheelchairOf(wheelchair),
  }));
  const byCode = new Map(stops.map((stop) => [stop.code, stop]));
  let routes: readonly RouteSummary[] | null = null;
  const departuresQuery = db.prepare(DEPARTURES_SQL);
  const routeTripsQuery = db.prepare(ROUTE_TRIPS_SQL);
  const callsQuery = db.prepare(`
    SELECT ps.sequence, ts.arrive, ts.depart FROM timing_stops ts
    JOIN timings tm ON tm.id = ts.timing JOIN pattern_stops ps ON ps.pattern = tm.pattern AND ps.seq = ts.seq
    WHERE ts.timing = ? ORDER BY ts.seq
  `);
  const callsOfTrip = `FROM trips t JOIN routes r ON r.id = t.route JOIN timing_stops ts ON ts.timing = t.timing
    JOIN timings tm ON tm.id = t.timing JOIN pattern_stops ps ON ps.pattern = tm.pattern AND ps.seq = ts.seq
    JOIN stops s ON s.id = ps.stop
    WHERE t.gtfs_id = ?`;
  const tripTimesQuery = db.prepare(`
    SELECT r.short_name AS route, r.agency, r.mode, ps.sequence, s.code, s.gtfs_id AS stop_id, t.start + ts.arrive AS arrive, t.start + ts.depart AS depart
    ${callsOfTrip} ORDER BY ts.seq
  `);
  const tripEndsQuery = db.prepare(`
    SELECT r.short_name AS route, r.agency, r.mode, t.start + ts.arrive AS arrive, t.start + ts.depart AS depart, s.lat, s.lon
    ${callsOfTrip} AND ts.seq IN ((SELECT min(seq) FROM timing_stops WHERE timing = t.timing), (SELECT max(seq) FROM timing_stops WHERE timing = t.timing))
    ORDER BY ts.seq
  `);
  const tripEndsCache = new Map<string, TripEnds | null>();
  const patternStopsQuery = db.prepare(`
    SELECT coalesce(c.name, s.name) AS name, s.code, s.lat, s.lon, ps.shape_metres
    FROM pattern_stops ps
    JOIN stops s ON s.id = ps.stop
    LEFT JOIN stop_codes c ON c.code = s.code
    WHERE ps.pattern = ?
    ORDER BY ps.seq
  `);
  const patternShapeQuery = db.prepare('SELECT sh.points FROM patterns p JOIN shapes sh ON sh.id = p.shape WHERE p.id = ?');
  // The points are read apart from the stops, because a join would copy the whole shape once for each stop.
  const shapeQuery = db.prepare('SELECT points FROM shapes WHERE id = ?');
  const tripShapeQuery = db.prepare(`
    SELECT p.shape, ps.sequence, ps.shape_metres
    FROM trips t
    JOIN timings tm ON tm.id = t.timing
    JOIN patterns p ON p.id = tm.pattern
    JOIN pattern_stops ps ON ps.pattern = p.id
    WHERE t.gtfs_id = ? AND ps.shape_metres IS NOT NULL
    ORDER BY ps.seq
  `);
  const tripsJoinRoutes = `
    FROM trips t
    JOIN routes r ON r.id = t.route`;
  // CROSS JOIN makes SQLite start from the route, because its planner otherwise scans every timing to count a route's trips.
  const hasTripsByRouteIndex = db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'trips_by_route'").get() !== undefined;
  const countFrom = hasTripsByRouteIndex
    ? 'FROM routes r CROSS JOIN trips t ON t.route = r.id'
    : tripsJoinRoutes;
  const scheduledCalls = (from: string) => `
    ${from}
    JOIN timings tm ON tm.id = t.timing
    JOIN timing_stops ts ON ts.timing = tm.id
    JOIN pattern_stops ps ON ps.pattern = tm.pattern AND ps.seq = ts.seq
    JOIN stops s ON s.id = ps.stop
    WHERE r.short_name = :route AND r.agency = :agency
      AND t.service IN (SELECT service FROM active)
      AND (:code IS NULL OR (:agency = 'oc-transpo' AND s.code = :code) OR (:agency != 'oc-transpo' AND s.gtfs_id = :code))
  `;
  const scheduledTripsQuery = db.prepare(`
    WITH ${ACTIVE_SERVICES}
    SELECT count(DISTINCT t.id) AS n
    ${scheduledCalls(countFrom)}
      AND (:hour IS NULL OR ((t.start + ts.depart) / 3600) % 24 = :hour)
  `);
  const scheduledTripsByHourQuery = db.prepare(`
    WITH ${ACTIVE_SERVICES}
    SELECT ((t.start + ts.depart) / 3600) % 24 AS hour, count(DISTINCT t.id) AS n
    ${scheduledCalls(tripsJoinRoutes)}
    GROUP BY ((t.start + ts.depart) / 3600) % 24
  `);
  const dayTypeTripsQuery = db.prepare(`
    WITH ${ACTIVE_SERVICES}
    SELECT c.days, count(*) AS trips
    FROM trips t
    JOIN routes r ON r.id = t.route
    LEFT JOIN calendar c ON c.service = t.service AND c.start_date <= :date AND c.end_date >= :date
    WHERE r.agency = :agency AND r.mode = 'bus'
      AND t.service IN (SELECT service FROM active)
    GROUP BY c.days
  `);
  const cancelledRegularDayQuery = db.prepare(`
    SELECT 1 FROM calendar c
    JOIN calendar_dates cd ON cd.service = c.service
    WHERE cd.date = :date AND cd.added = 0
      AND c.start_date <= :date AND c.end_date >= :date
      AND (c.days & :dayBit) != 0
      AND EXISTS (
        SELECT 1 FROM trips t
        JOIN routes r ON r.id = t.route
        WHERE t.service = c.service AND r.agency = :agency AND r.mode = 'bus'
      )
    LIMIT 1
  `);
  const platformsQuery = db.prepare('SELECT gtfs_id, platform FROM stops WHERE code = ?');
  const headsignQuery = db.prepare('SELECT headsign FROM trips WHERE gtfs_id = ?');
  const stopNameQuery = db.prepare('SELECT name FROM stops WHERE gtfs_id = ? LIMIT 1');
  const tripDirectionQuery = db.prepare(directionsSql('t.gtfs_id = ?'));
  const routeDirectionsQuery = db.prepare(directionsSql('r.agency = ? AND r.short_name = ?'));
  const patternStopIdsQuery = db.prepare('SELECT s.gtfs_id FROM pattern_stops ps JOIN stops s ON s.id = ps.stop WHERE ps.pattern = ? ORDER BY ps.seq');
  const tripDirectionCache = new Map<string, TripDirection | null>();
  const routeDirectionsCache = new Map<string, ReturnType<Schedule['routeDirections']>>();
  const direction = (row: DirectionRow): TripDirection => ({
    headsign: row.headsign,
    from: { name: row.from_name, code: row.from_code },
    to: { name: row.to_name, code: row.to_code },
  });
  const stopNameByAgencyQuery = db.prepare(`
    SELECT s.name FROM stops s
    WHERE s.gtfs_id = ? AND EXISTS (
      SELECT 1 FROM pattern_stops ps
      JOIN timings tm ON tm.pattern = ps.pattern
      JOIN trips t ON t.timing = tm.id
      JOIN routes r ON r.id = t.route
      WHERE ps.stop = s.id AND r.agency = ?
    )
    LIMIT 1
  `);
  const stopNameByCodePresence = {
    'oc-transpo': db.prepare('SELECT name FROM stops WHERE gtfs_id = ? AND code IS NOT NULL LIMIT 1'),
    sto: db.prepare('SELECT name FROM stops WHERE gtfs_id = ? AND code IS NULL LIMIT 1'),
  } as const;
  const activeServicesQuery = db.prepare(`WITH ${ACTIVE_SERVICES} SELECT service FROM active ORDER BY service`);
  const timezone = metaValue('timezone');
  let timetable: Timetable | null = null;
  const dayTypeCache = new Map<string, DayType | null>();
  const headsignCache = new Map<string, string | null>();
  const stopNameCache = new Map<string, string | null>();
  const activeKeyCache = new Map<number, string>();
  const scheduledCountCache = new Map<string, number>();
  const scheduledByHourCache = new Map<string, ReadonlyMap<number, number>>();
  const activeKeyFor = (serviceDate: Temporal.PlainDate): string => {
    return getOrSet(activeKeyCache, toGtfsDate(serviceDate), () => activeServicesQuery.all(serviceDateParams(serviceDate)).map((row) => row['service']).join('\0'));
  };

  return {
    timezone,
    feedStart: fromGtfsDate(Number(metaValue('feed_start'))),
    feedEnd: fromGtfsDate(Number(metaValue('feed_end'))),
    stops,
    get routes() {
      return (routes ??= readRoutes(db));
    },
    stop: (code) => byCode.get(code),
    departures({ code, serviceDate, fromSecs, toSecs = Number.MAX_SAFE_INTEGER, limit, route }) {
      const rows = departuresQuery.all({
        ...serviceDateParams(serviceDate),
        fromSecs,
        toSecs,
        code,
        route,
        limit,
      }) as DepartureRow[];
      return rows.map(({ gtfs_id: gtfsId, timing, start, ...departure }) => ({
        ...departure,
        trip: { gtfsId, timing, start },
      }));
    },
    routeTrips({ route, agency, serviceDate }) {
      const rows = routeTripsQuery.all({ ...serviceDateParams(serviceDate), route, agency }) as RouteTripRow[];
      return rows.map((row) => ({
        secs: row.secs,
        pattern: row.pattern,
        headsign: row.headsign,
        from: { name: row.from_name, code: row.from_code },
        to: { name: row.to_name, code: row.to_code },
      }));
    },
    calls({ timing, start }) {
      const rows = callsQuery.all(timing) as CallRow[];
      return {
        sequence: rows.map((row) => row.sequence),
        arrive: rows.map((row) => start + row.arrive),
        depart: rows.map((row) => start + row.depart),
      };
    },
    tripTimes(gtfsId) {
      const rows = tripTimesQuery.all(gtfsId) as TripCallRow[];
      const first = rows[0];
      if (!first) return null;
      const calls = new Map<number, { readonly stop: StopCode | null; readonly stopId: string; readonly arrive: number; readonly depart: number }>();
      for (const row of rows) calls.set(row.sequence, { stop: row.code, stopId: row.stop_id, arrive: row.arrive, depart: row.depart });
      return { route: first.route, agency: first.agency, mode: first.mode, calls, start: first.depart };
    },
    tripEnds(gtfsId) {
      return getOrSet(tripEndsCache, gtfsId, () => {
        const rows = tripEndsQuery.all(gtfsId) as TripEndRow[];
        const first = rows[0];
        const last = rows.at(-1);
        return first && last
          ? { route: first.route, agency: first.agency, mode: first.mode, start: first.depart, end: last.arrive, first: { lat: first.lat, lon: first.lon }, last: { lat: last.lat, lon: last.lon } }
          : null;
      });
    },
    tripShape(gtfsId) {
      const rows = tripShapeQuery.all(gtfsId) as TripShapeRow[];
      const first = rows[0];
      if (!first) return null;
      const shape = shapeQuery.get(first.shape) as { points: Uint8Array } | undefined;
      if (!shape) return null;
      const stopMetres = new Map<number, number>();
      for (const row of rows) stopMetres.set(row.sequence, row.shape_metres);
      return { points: decodeShape(shape.points), stopMetres };
    },
    patternMap(pattern) {
      const rows = patternStopsQuery.all(pattern) as PatternStopMapRow[];
      const stops = rows.map((row) => ({ name: row.name, code: row.code, location: { lat: row.lat, lon: row.lon } }));
      const shape = patternShapeQuery.get(pattern) as { points: Uint8Array } | undefined;
      const start = rows[0]?.shape_metres ?? null;
      const end = rows.at(-1)?.shape_metres ?? null;
      const path = shape && start !== null && end !== null ? slicePath(decodeShape(shape.points), start, end) : stops.map((stop) => stop.location);
      return { path, stops };
    },
    scheduledTrips({ route, agency = 'oc-transpo', stop, serviceDate, hour }) {
      const key = `${activeKeyFor(serviceDate)}\0${agency}\0${route}\0${stop ?? ''}\0${hour ?? ''}`;
      return getOrSet(scheduledCountCache, key, () => (scheduledTripsQuery.get({ ...serviceDateParams(serviceDate), agency, route, code: stop, hour }) as { n: number }).n);
    },
    scheduledTripsByHour({ route, agency = 'oc-transpo', stop, serviceDate }) {
      const key = `${activeKeyFor(serviceDate)}\0${agency}\0${route}\0${stop ?? ''}`;
      return getOrSet(scheduledByHourCache, key, () => {
        const rows = scheduledTripsByHourQuery.all({ ...serviceDateParams(serviceDate), agency, route, code: stop }) as HourCountRow[];
        return new Map(rows.map(({ hour, n }) => [hour, n] as const));
      });
    },
    dayType(serviceDate, agency = 'oc-transpo') {
      return getOrSet(dayTypeCache, `${agency}\0${toGtfsDate(serviceDate)}`, () => {
        const params = { ...serviceDateParams(serviceDate), agency };
        let weekday = 0;
        let saturday = 0;
        let sunday = 0;
        let exceptionOnly = 0;
        for (const { days, trips } of dayTypeTripsQuery.all(params) as DayTypeRow[]) {
          if (days === null || days === 0) {
            exceptionOnly += trips;
            continue;
          }
          if ((days & 0b0011111) !== 0) weekday += trips;
          if ((days & 0b0100000) !== 0) saturday += trips;
          if ((days & 0b1000000) !== 0) sunday += trips;
        }
        if (weekday + saturday + sunday > 0) {
          if (sunday > saturday && sunday > weekday) return 'sunday';
          if (saturday > weekday && saturday > sunday) return 'saturday';
          return weekday > saturday && weekday > sunday ? 'weekday' : null;
        }
        return exceptionOnly > 0 && serviceDate.dayOfWeek <= 5 && cancelledRegularDayQuery.get(params) !== undefined ? 'sunday' : null;
      });
    },
    platforms(code) {
      return new Map((platformsQuery.all(code) as PlatformRow[]).map(({ gtfs_id: gtfsId, platform }) => [gtfsId, platform] as const));
    },
    tripDirection(gtfsId) {
      return getOrSet(tripDirectionCache, gtfsId, () => {
        const row = tripDirectionQuery.get(gtfsId) as DirectionRow | undefined;
        return row ? direction(row) : null;
      });
    },
    routeDirections(agency, route) {
      return getOrSet(routeDirectionsCache, `${agency}\0${route}`, () =>
        (routeDirectionsQuery.all(agency, route) as DirectionRow[]).map((row) => ({
          ...direction(row),
          stops: (patternStopIdsQuery.all(row.pattern) as { gtfs_id: string }[]).map((stop) => stop.gtfs_id),
        })),
      );
    },
    headsign(gtfsId) {
      return getOrSet(headsignCache, gtfsId, () => (headsignQuery.get(gtfsId) as { headsign: string } | undefined)?.headsign ?? null);
    },
    stopName(gtfsId, agency) {
      return getOrSet(stopNameCache, `${agency ?? ''}\0${gtfsId}`, () => {
        const known = agency && (stopNameByAgencyQuery.get(gtfsId, agency) ?? stopNameByCodePresence[agency].get(gtfsId));
        return ((known || stopNameQuery.get(gtfsId)) as { name: string } | undefined)?.name ?? null;
      });
    },
    importedOn() {
      const value = meta.get('imported_at');
      return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
    },
    timetable: () => (timetable ??= readTimetable(db, timezone, streets(), bikeStreets())),
    close: () => db.close(),
  };
  } catch (error) {
    if (db.isOpen) db.close();
    throw error;
  }
}
