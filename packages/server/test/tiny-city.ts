import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { importGtfs } from '../src/schedule/import.ts';
import { openSchedule, type Schedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';
import { buildStreetGraph, type StreetGraph } from '../src/streets/street-graph.ts';
import { createStreets } from '../src/streets/streets.ts';

/** Metres east and north of the middle of town. */
export type Spot = readonly [east: number, north: number];

export function place([east, north]: Spot) {
  const latitude = 45.4 + north / 111_195;
  return { latitude, longitude: -75.7 + east / (111_195 * Math.cos((45.4 * Math.PI) / 180)) };
}

/** "A 08:00" is a call at stop A, and "A 08:00-08:02" one that waits there. Add "board only" or "alight only" to restrict it. */
type Call = string;

type City = {
  /** Stops get codes 1001, 1002, ... in order, except those listed in `uncoded`. */
  stops: Record<string, Spot>;
  uncoded?: string[];
  /** Stops that share the code of another, as the platforms of a station do. */
  platformOf?: Record<string, string>;
  /** GTFS wheelchair_boarding by stop. Left blank for the others. */
  wheelchair?: Record<string, 0 | 1 | 2>;
  /** Without streets, walks are estimated. */
  streets?: Spot[][];
  /** `wheelchair` is GTFS wheelchair_accessible, blank without it. */
  trips: { route: string; calls: Call[]; service?: 'daily' | 'tuesday'; along?: Spot[]; wheelchair?: 0 | 1 | 2 }[];
};

export type TinyCity = { dbPath: string; schedule: Schedule; stop(name: string): { stop_code: string } };

/** Streets that cross join only where both have a point at the same spot. */
export function streetGraph(streets: Spot[][]): StreetGraph {
  const ids = new Map<string, number>();
  const places = new Map<number, readonly [number, number]>();
  const ways = streets.map((spots) => ({
    nodes: spots.map((spot) => {
      const id = ids.get(String(spot)) ?? ids.size + 1;
      ids.set(String(spot), id);
      const { latitude, longitude } = place(spot);
      places.set(id, [latitude, longitude]);
      return id;
    }),
  }));
  return buildStreetGraph(ways, places);
}

/** Imports a timetable small enough to read in the test. Routes starting with L are O-Train lines. */
export async function tinyCity({ stops, uncoded = [], platformOf = {}, wheelchair = {}, streets, trips }: City): Promise<TinyCity> {
  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-city-'));
  const write = (name: string, rows: (string | number)[][]) =>
    writeFileSync(join(dir, `${name}.txt`), rows.map((row) => row.join(',')).join('\n'));
  const codes = new Map(Object.keys(stops).map((name, i) => [name, String(1001 + i)]));

  for (const [platform, station] of Object.entries(platformOf)) codes.set(platform, codes.get(station)!);

  write('agency', [['agency_timezone'], ['America/Toronto']]);
  write('feed_info', [['feed_start_date', 'feed_end_date'], [20270308, 20270331]]);
  write('calendar', [
    ['service_id', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'start_date', 'end_date'],
    ['daily', 1, 1, 1, 1, 1, 1, 1, 20270308, 20270331],
    ['tuesday', 0, 1, 0, 0, 0, 0, 0, 20270308, 20270331],
  ]);
  write('routes', [
    ['route_id', 'route_short_name', 'route_type'],
    ...[...new Set(trips.map((trip) => trip.route))].map((route) => [route, route, route.startsWith('L') ? 0 : 3]),
  ]);
  write('stops', [
    ['stop_id', 'stop_code', 'stop_name', 'stop_lat', 'stop_lon', 'location_type', 'wheelchair_boarding'],
    ...Object.entries(stops).map(([name, spot]) => {
      const { latitude, longitude } = place(spot);
      return [name, uncoded.includes(name) ? '' : codes.get(name)!, name, latitude, longitude, 0, wheelchair[name] ?? ''];
    }),
  ]);
  write('shapes', [
    ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence'],
    ...trips.flatMap(({ along = [] }, t) =>
      along.map((spot, i) => [`shape${t}`, place(spot).latitude, place(spot).longitude, i]),
    ),
  ]);
  write('trips', [
    ['route_id', 'service_id', 'trip_id', 'trip_headsign', 'shape_id', 'wheelchair_accessible'],
    ...trips.map(({ route, service = 'daily', along, wheelchair = '' }, t) => [
      route,
      service,
      `trip${t}`,
      `${route} headsign`,
      along ? `shape${t}` : '',
      wheelchair,
    ]),
  ]);
  write('stop_times', [
    ['trip_id', 'arrival_time', 'departure_time', 'stop_id', 'stop_sequence', 'pickup_type', 'drop_off_type'],
    ...trips.flatMap(({ calls }, t) =>
      calls.map((call, i) => {
        const [stop = '', time = ''] = call.split(' ');
        const [arrive = '', depart = arrive] = time.split('-').map((clock) => (clock.length === 5 ? `${clock}:00` : clock));
        return [`trip${t}`, arrive, depart, stop, i, call.includes('alight only') ? 1 : 0, call.includes('board only') ? 1 : 0];
      }),
    ),
  ]);

  const dbPath = join(dir, 'gtfs.sqlite');
  await importGtfs([{ agency: 'oc-transpo', source: directorySource(dir) }], dbPath);
  const schedule = openSchedule(dbPath, () => (streets ? createStreets(streetGraph(streets)) : null));
  if (!schedule) throw new Error('tiny city database was not built');
  return { dbPath, schedule, stop: (name) => ({ stop_code: codes.get(name)! }) };
}
