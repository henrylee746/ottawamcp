import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import type { LatLon } from '../geo.ts';
import { type Mode, ModeSchema } from './mode.ts';
import { SCHEMA_VERSION } from './schema.ts';
import { ACTIVE_SERVICES, serviceDateParams } from './service-day.ts';
import { type StopCode, StopCodeSchema } from './stop-code.ts';
import type { Streets } from '../streets/streets.ts';
import { readTimetable, type Timetable } from './timetable.ts';

export const RouteRefSchema = z.object({ route: z.string(), mode: ModeSchema });
export type RouteRef = z.infer<typeof RouteRefSchema>;

export type StopSummary = {
  readonly code: StopCode;
  readonly name: string;
  readonly location: LatLon;
  readonly routes: readonly RouteRef[];
};

/** A scheduled departure, `secs` after the start of its service day (may exceed 24h). */
export type ScheduledDeparture = {
  readonly secs: number;
  readonly route: string;
  readonly mode: Mode;
  readonly headsign: string;
  readonly platform: string | null;
};

export type Schedule = {
  readonly timezone: string;
  readonly feedStart: Temporal.PlainDate;
  readonly feedEnd: Temporal.PlainDate;
  readonly stops: readonly StopSummary[];
  stop(code: StopCode): StopSummary | undefined;
  /** Departures of one service day at every platform of `code`, at or after `fromSecs`, earliest first. */
  departures(query: {
    code: StopCode;
    serviceDate: Temporal.PlainDate;
    fromSecs: number;
    limit: number;
    route: string | null;
  }): ScheduledDeparture[];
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
});
const DepartureRow = z.object({
  secs: z.number().int(),
  route: z.string(),
  mode: ModeSchema,
  headsign: z.string(),
  platform: z.string().nullable(),
});

const DEPARTURES_SQL = `
WITH ${ACTIVE_SERVICES}
SELECT t.start + ts.depart AS secs, r.short_name AS route, r.mode, coalesce(ps.headsign, t.headsign) AS headsign, s.platform
FROM stops s
JOIN pattern_stops ps ON ps.stop = s.id AND ps.can_board = 1
JOIN timings tm ON tm.pattern = ps.pattern
JOIN timing_stops ts ON ts.timing = tm.id AND ts.seq = ps.seq
JOIN trips t ON t.timing = tm.id AND t.service IN (SELECT service FROM active) AND t.start >= :fromSecs - ts.depart
JOIN routes r ON r.id = t.route
WHERE s.code = :code
  AND (:route IS NULL OR r.short_name = :route)
ORDER BY secs
LIMIT :limit
`;

function fromGtfsDate(value: string): Temporal.PlainDate {
  const n = Number(value);
  return Temporal.PlainDate.from({ year: Math.floor(n / 10_000), month: Math.floor(n / 100) % 100, day: n % 100 });
}

/**
 * Opens the database built by `pnpm build:gtfs`, or returns null when it does not exist. Throws when its format is old.
 * `streets` is asked for when the first trip is planned. Without streets, walks are estimated.
 */
export function openSchedule(path: string, streets: () => Streets | null = () => null): Schedule | null {
  if (!existsSync(path)) return null;
  const db = new DatabaseSync(path, { readOnly: true });
  if (db.prepare('PRAGMA user_version').get()?.['user_version'] !== SCHEMA_VERSION) {
    db.close();
    throw new ToolError(
      'OUTDATED_DATABASE',
      `The schedule database at ${path} was built by another version of ottawamcp. Rebuild with \`pnpm build:gtfs\`, then retry.`,
    );
  }
  const meta = new Map(db.prepare('SELECT key, value FROM meta').all().map((row) => {
    const { key, value } = MetaRow.parse(row);
    return [key, value] as const;
  }));
  const metaValue = (key: string): string => {
    const value = meta.get(key);
    if (value === undefined) throw new Error(`Schedule database ${path} has no ${key}; rebuild it with pnpm build:gtfs`);
    return value;
  };

  const stops: StopSummary[] = db
    .prepare('SELECT code, name, lat, lon, routes FROM stop_codes ORDER BY code')
    .all()
    .map((row) => {
      const parsed = StopCodeRow.parse(row);
      return { code: parsed.code, name: parsed.name, location: { lat: parsed.lat, lon: parsed.lon }, routes: parsed.routes };
    });
  const byCode = new Map(stops.map((stop) => [stop.code, stop]));
  const departuresQuery = db.prepare(DEPARTURES_SQL);
  const timezone = metaValue('timezone');
  let timetable: Timetable | null = null;

  return {
    timezone,
    feedStart: fromGtfsDate(metaValue('feed_start')),
    feedEnd: fromGtfsDate(metaValue('feed_end')),
    stops,
    stop: (code) => byCode.get(code),
    departures({ code, serviceDate, fromSecs, limit, route }) {
      const rows = departuresQuery.all({
        ...serviceDateParams(serviceDate),
        fromSecs,
        code,
        route,
        limit,
      });
      return rows.map((row) => DepartureRow.parse(row));
    },
    timetable: () => (timetable ??= readTimetable(db, timezone, streets())),
    close: () => db.close(),
  };
}
