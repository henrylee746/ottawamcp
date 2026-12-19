import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import type { LatLon } from '../geo.ts';
import type { Calls } from '../live/predict.ts';
import { type Agency, AgencySchema } from './agency.ts';
import { type Mode, ModeSchema } from './mode.ts';
import { SCHEMA_VERSION } from './schema.ts';
import { ACTIVE_SERVICES, serviceDateParams } from './service-day.ts';
import type { DayType } from '../reliability/history.ts';
import { decodeShape } from './shape.ts';
import { type StopCode, StopCodeSchema } from './stop-code.ts';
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

/** `gtfsId` is the trip's id in live data. `timing` and `start` identify its times in this database. */
export type ScheduledTrip = { readonly gtfsId: string; readonly timing: number; readonly start: number };

/** One trip's calls by stop sequence, in seconds after the start of the service day. `stop` is the stop's rider-facing code, null when it has none. */
export type TripTimes = {
  readonly route: string;
  readonly agency: Agency;
  readonly mode: Mode;
  readonly calls: ReadonlyMap<number, { readonly stop: StopCode | null; readonly arrive: number; readonly depart: number }>;
  /** When the trip leaves its first stop. */
  readonly start: number;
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
  /** Every call of a trip, in seconds after the start of its service day. */
  calls(trip: ScheduledTrip): Calls;
  /** A trip by its id in live data, or null when the timetable does not have it. */
  tripTimes(gtfsId: string): TripTimes | null;
  /** The trip's shape and stop distances along it, or null when the timetable has no shape for it. */
  tripShape(gtfsId: string): TripShape | null;
  /** How many OC Transpo trips of `route` run on `serviceDate`, optionally at one stop and hour. */
  scheduledTrips(query: {
    route: string;
    stop: StopCode | null;
    serviceDate: Temporal.PlainDate;
    hour: number | null;
  }): number;
  /** What `scheduledTrips` gives for each hour of `serviceDate`, by hour. An hour with no trip is absent. */
  scheduledTripsByHour(query: { route: string; stop: StopCode | null; serviceDate: Temporal.PlainDate }): ReadonlyMap<number, number>;
  /** Day type the OC Transpo bus timetable actually runs on `serviceDate`, or null when the timetable cannot tell. */
  dayType(serviceDate: Temporal.PlainDate): DayType | null;
  /** The platform of each stop with `code`, by its stop id in live data. */
  platforms(code: StopCode): ReadonlyMap<string, string | null>;
  /** The headsign of a trip by its id in live data, or null when the timetable does not have it. */
  headsign(gtfsId: string): string | null;
  /** The name of a stop by its id in live data, or null when the timetable does not have it. */
  stopName(gtfsId: string): string | null;
  /** The day the timetable was imported, as YYYY-MM-DD, or null when that was not recorded. */
  importedOn(): string | null;
  /** The timetable for trip planning. Read from the database on first use, which takes a moment. */
  timetable(): Timetable;
  close(): void;
};

const MetaRow = z.object({ key: z.string(), value: z.string() });
const StopCodeRow = z.object({
  code: StopCodeSchema,
  name: z.string(),
  lat: z.number(),
  lon: z.number(),
  routes: z.string().transform((json) => z.array(RouteRefSchema).parse(JSON.parse(json))),
  wheelchair: z.number().int().transform(wheelchairOf),
});
const DepartureRow = z.object({
  secs: z.number().int(),
  route: z.string(),
  mode: ModeSchema,
  headsign: z.string(),
  platform: z.string().nullable(),
  gtfs_id: z.string(),
  timing: z.number().int(),
  start: z.number().int(),
  position: z.number().int(),
});
const RouteRow = z.object({ id: z.number().int(), agency: AgencySchema, route: z.string(), mode: ModeSchema, name: z.string() });
const RouteHeadsignRow = z.object({ route: z.number().int(), headsign: z.string() });
const HeadsignRow = z.object({ headsign: z.string() });
const PlatformRow = z.object({ gtfs_id: z.string(), platform: z.string().nullable() });
const CallRow = z.object({ sequence: z.number().int(), arrive: z.number().int(), depart: z.number().int() });
const TripCallRow = CallRow.extend({ route: z.string(), agency: AgencySchema, mode: ModeSchema, code: z.string().nullable() });
const TripShapeRow = z.object({ points: z.instanceof(Uint8Array), sequence: z.number().int(), shape_metres: z.number() });
const CountRow = z.object({ n: z.number().int() });
const HourCountRow = CountRow.extend({ hour: z.number().int() });
const DayTypeRow = z.object({ days: z.number().int().nullable(), trips: z.number().int() });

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

function fromGtfsDate(value: string): Temporal.PlainDate {
  const n = Number(value);
  return Temporal.PlainDate.from({ year: Math.floor(n / 10_000), month: Math.floor(n / 100) % 100, day: n % 100 });
}

const numberOrder = new Intl.Collator('en', { numeric: true });

/**
 * The timetable lists a route once for each of its route ids, often with the same name. They are one route to a rider,
 * so they merge on agency, number and name.
 */
function readRoutes(db: DatabaseSync): RouteSummary[] {
  const merged = new Map<string, { summary: Omit<RouteSummary, 'headsigns'>; headsigns: Set<string> }>();
  const keyOfId = new Map<number, string>();
  for (const row of db.prepare('SELECT id, agency, short_name AS route, mode, long_name AS name FROM routes').all()) {
    const { id, ...summary } = RouteRow.parse(row);
    const key = `${summary.agency}\0${summary.route}\0${summary.name}`;
    keyOfId.set(id, key);
    if (!merged.has(key)) merged.set(key, { summary, headsigns: new Set() });
  }
  for (const row of db.prepare('SELECT DISTINCT route, headsign FROM trips').all()) {
    const { route, headsign } = RouteHeadsignRow.parse(row);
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
export function openSchedule(path: string, streets: () => Streets | null = () => null): Schedule | null {
  if (!existsSync(path)) return null;
  const db = new DatabaseSync(path, { readOnly: true });
  if (db.prepare('PRAGMA user_version').get()?.['user_version'] !== SCHEMA_VERSION) {
    db.close();
    throw new ToolError(
      'OUTDATED_DATABASE',
      `The schedule database at ${path} was built by another version of ottawamcp. Rebuild with \`bun run build:gtfs\`, then retry.`,
      `La base de données de l’horaire à ${path} a été créée par une autre version d’ottawamcp. Reconstruisez-la avec \`bun run build:gtfs\`, puis réessayez.`,
    );
  }
  const meta = new Map(db.prepare('SELECT key, value FROM meta').all().map((row) => {
    const { key, value } = MetaRow.parse(row);
    return [key, value] as const;
  }));
  const metaValue = (key: string): string => {
    const value = meta.get(key);
    if (value === undefined) throw new Error(`Schedule database ${path} has no ${key}; rebuild it with bun run build:gtfs`);
    return value;
  };

  const stops: StopSummary[] = db
    .prepare('SELECT code, name, lat, lon, routes, wheelchair FROM stop_codes ORDER BY code')
    .all()
    .map((row) => {
      const { lat, lon, ...stop } = StopCodeRow.parse(row);
      return { ...stop, location: { lat, lon } };
    });
  const byCode = new Map(stops.map((stop) => [stop.code, stop]));
  const routes = readRoutes(db);
  const departuresQuery = db.prepare(DEPARTURES_SQL);
  const callsQuery = db.prepare(`
    SELECT ps.sequence, ts.arrive, ts.depart FROM timing_stops ts
    JOIN timings tm ON tm.id = ts.timing JOIN pattern_stops ps ON ps.pattern = tm.pattern AND ps.seq = ts.seq
    WHERE ts.timing = ? ORDER BY ts.seq
  `);
  const tripTimesQuery = db.prepare(`
    SELECT r.short_name AS route, r.agency, r.mode, ps.sequence, s.code, t.start + ts.arrive AS arrive, t.start + ts.depart AS depart
    FROM trips t JOIN routes r ON r.id = t.route JOIN timing_stops ts ON ts.timing = t.timing
    JOIN timings tm ON tm.id = t.timing JOIN pattern_stops ps ON ps.pattern = tm.pattern AND ps.seq = ts.seq
    JOIN stops s ON s.id = ps.stop
    WHERE t.gtfs_id = ? ORDER BY ts.seq
  `);
  const tripShapeQuery = db.prepare(`
    SELECT sh.points, ps.sequence, ps.shape_metres
    FROM trips t
    JOIN timings tm ON tm.id = t.timing
    JOIN patterns p ON p.id = tm.pattern
    JOIN shapes sh ON sh.id = p.shape
    JOIN pattern_stops ps ON ps.pattern = p.id
    WHERE t.gtfs_id = ? AND ps.shape_metres IS NOT NULL
    ORDER BY ps.seq
  `);
  const scheduledCalls = `
    FROM trips t
    JOIN routes r ON r.id = t.route
    JOIN timings tm ON tm.id = t.timing
    JOIN timing_stops ts ON ts.timing = tm.id
    JOIN pattern_stops ps ON ps.pattern = tm.pattern AND ps.seq = ts.seq
    JOIN stops s ON s.id = ps.stop
    WHERE r.short_name = :route AND r.agency = 'oc-transpo'
      AND t.service IN (SELECT service FROM active)
      AND (:code IS NULL OR s.code = :code)
  `;
  const scheduledTripsQuery = db.prepare(`
    WITH ${ACTIVE_SERVICES}
    SELECT count(DISTINCT t.id) AS n
    ${scheduledCalls}
      AND (:hour IS NULL OR ((t.start + ts.depart) / 3600) % 24 = :hour)
  `);
  const scheduledTripsByHourQuery = db.prepare(`
    WITH ${ACTIVE_SERVICES}
    SELECT ((t.start + ts.depart) / 3600) % 24 AS hour, count(DISTINCT t.id) AS n
    ${scheduledCalls}
    GROUP BY ((t.start + ts.depart) / 3600) % 24
  `);
  const dayTypeTripsQuery = db.prepare(`
    WITH ${ACTIVE_SERVICES}
    SELECT c.days, count(*) AS trips
    FROM trips t
    JOIN routes r ON r.id = t.route
    LEFT JOIN calendar c ON c.service = t.service
    WHERE r.agency = 'oc-transpo' AND r.mode = 'bus'
      AND t.service IN (SELECT service FROM active)
    GROUP BY c.days
  `);
  const cancelledRegularDayQuery = db.prepare(`
    SELECT 1 FROM calendar c
    JOIN calendar_dates cd ON cd.service = c.service
    WHERE cd.date = :date AND cd.added = 0
      AND c.start_date <= :date AND c.end_date >= :date
      AND (c.days & :dayBit) != 0
    LIMIT 1
  `);
  const platformsQuery = db.prepare('SELECT gtfs_id, platform FROM stops WHERE code = ?');
  const headsignQuery = db.prepare('SELECT headsign FROM trips WHERE gtfs_id = ?');
  const stopNameQuery = db.prepare('SELECT name FROM stops WHERE gtfs_id = ?');
  const timezone = metaValue('timezone');
  let timetable: Timetable | null = null;

  return {
    timezone,
    feedStart: fromGtfsDate(metaValue('feed_start')),
    feedEnd: fromGtfsDate(metaValue('feed_end')),
    stops,
    routes,
    stop: (code) => byCode.get(code),
    departures({ code, serviceDate, fromSecs, toSecs = Number.MAX_SAFE_INTEGER, limit, route }) {
      const rows = departuresQuery.all({
        ...serviceDateParams(serviceDate),
        fromSecs,
        toSecs,
        code,
        route,
        limit,
      });
      return rows.map((row) => {
        const { gtfs_id: gtfsId, timing, start, ...departure } = DepartureRow.parse(row);
        return { ...departure, trip: { gtfsId, timing, start } };
      });
    },
    calls({ timing, start }) {
      const rows = callsQuery.all(timing).map((row) => CallRow.parse(row));
      return {
        sequence: rows.map((row) => row.sequence),
        arrive: rows.map((row) => start + row.arrive),
        depart: rows.map((row) => start + row.depart),
      };
    },
    tripTimes(gtfsId) {
      const rows = tripTimesQuery.all(gtfsId).map((row) => TripCallRow.parse(row));
      const first = rows[0];
      if (!first) return null;
      const calls = rows.map(({ sequence, code, arrive, depart }) => [sequence, { stop: code === null ? null : StopCodeSchema.parse(code), arrive, depart }] as const);
      return { route: first.route, agency: first.agency, mode: first.mode, calls: new Map(calls), start: first.depart };
    },
    tripShape(gtfsId) {
      const rows = tripShapeQuery.all(gtfsId).map((row) => TripShapeRow.parse(row));
      const first = rows[0];
      if (!first) return null;
      return {
        points: decodeShape(first.points),
        stopMetres: new Map(rows.map((row) => [row.sequence, row.shape_metres] as const)),
      };
    },
    scheduledTrips({ route, stop, serviceDate, hour }) {
      const row = scheduledTripsQuery.get({ ...serviceDateParams(serviceDate), route, code: stop, hour });
      return CountRow.parse(row).n;
    },
    scheduledTripsByHour({ route, stop, serviceDate }) {
      const rows = scheduledTripsByHourQuery.all({ ...serviceDateParams(serviceDate), route, code: stop });
      return new Map(rows.map((row) => {
        const { hour, n } = HourCountRow.parse(row);
        return [hour, n] as const;
      }));
    },
    dayType(serviceDate) {
      const params = serviceDateParams(serviceDate);
      const rows = dayTypeTripsQuery.all(params).map((row) => DayTypeRow.parse(row));
      if (rows.length === 0) return null;
      let weekday = 0;
      let saturday = 0;
      let sunday = 0;
      let exceptionOnly = 0;
      for (const { days, trips } of rows) {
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
        if (weekday > saturday && weekday > sunday) return 'weekday';
        return null;
      }
      if (exceptionOnly > 0 && serviceDate.dayOfWeek <= 5 && cancelledRegularDayQuery.get(params) !== undefined) {
        return 'sunday';
      }
      return null;
    },
    platforms(code) {
      return new Map(platformsQuery.all(code).map((row) => {
        const { gtfs_id: gtfsId, platform } = PlatformRow.parse(row);
        return [gtfsId, platform] as const;
      }));
    },
    headsign(gtfsId) {
      const row = headsignQuery.get(gtfsId);
      return row ? HeadsignRow.parse(row).headsign : null;
    },
    stopName(gtfsId) {
      const row = stopNameQuery.get(gtfsId);
      return row ? z.object({ name: z.string() }).parse(row).name : null;
    },
    importedOn() {
      const value = meta.get('imported_at');
      return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
    },
    timetable: () => (timetable ??= readTimetable(db, timezone, streets())),
    close: () => db.close(),
  };
}
