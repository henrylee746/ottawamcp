/** A predicted time is "08:05" on the test day, 2027-03-09. A call names its stop by sequence in the timetable, or by stop id on an extra trip. */
type Call = { sequence?: number; stop?: string; arrive?: string; depart?: string; skipped?: boolean };
/** An extra trip has a route and is not in the timetable. */
export type Update = { trip: string; date?: string; route?: string; cancelled?: boolean; extra?: { route: string }; calls?: Call[] };

export const unix = (clock: string, day = '2027-03-09') => Temporal.Instant.from(`${day}T${clock}-05:00`).epochMilliseconds / 1000;

function varint(value: number): number[] {
  const bytes: number[] = [];
  for (; value >= 128; value = Math.floor(value / 128)) bytes.push((value % 128) | 128);
  return [...bytes, value];
}
const number = (field: number, value: number) => [field << 3, ...varint(value)];
const nested = (field: number, bytes: readonly number[]) => [(field << 3) | 2, ...varint(bytes.length), ...bytes];
const text = (field: number, value: string) => nested(field, [...Buffer.from(value)]);

const float = (field: number, value: number) => [(field << 3) | 5, ...new Uint8Array(new Float32Array([value]).buffer)];
const feed = (madeAt: string, entities: readonly number[][], day = '2027-03-09') =>
  Uint8Array.from([...nested(1, [...text(1, '2.0'), ...number(3, unix(madeAt, day))]), ...entities.flat()]);

type Vehicle = { trip: string; date?: string; route: string; number: string; latitude: number; longitude: number; bearing?: number; seen: string; stop?: string };

/** A GTFS-realtime VehiclePositions feed, as OC Transpo would send it. */
export function vehicleFeedBytes(madeAt: string, vehicles: readonly Vehicle[]): Uint8Array {
  const entities = vehicles.map(({ trip, date = '20270309', route, number: painted, latitude, longitude, bearing, seen, stop }, i) =>
    nested(2, [
      ...text(1, String(i)),
      ...nested(4, [
        ...nested(1, [...text(1, trip), ...(date === '' ? [] : text(3, date)), ...text(5, route)]),
        ...nested(2, [...float(1, latitude), ...float(2, longitude), ...(bearing === undefined ? [] : float(3, bearing)), ...float(5, 8.5)]),
        ...number(5, unix(seen)),
        ...(stop === undefined ? [] : text(7, stop)),
        ...nested(8, text(1, painted)),
      ]),
    ]),
  );
  return feed(madeAt, entities);
}

/** A GTFS-realtime TripUpdates feed, as OC Transpo would send it. */
export function liveFeedBytes(madeAt: string, updates: readonly Update[], day = '2027-03-09'): Uint8Array {
  const defaultDate = day.replaceAll('-', '');
  const entities = updates.map(({ trip, date = defaultDate, cancelled = false, extra, route = extra?.route, calls = [] }, i) =>
    nested(2, [
      ...text(1, String(i)),
      ...nested(3, [
        ...nested(1, [...text(1, trip), ...(date === '' ? [] : text(3, date)), ...number(4, cancelled ? 3 : extra ? 8 : 0), ...(route === undefined ? [] : text(5, route))]),
        ...calls.flatMap(({ sequence, stop, arrive, depart, skipped }) =>
          nested(2, [
            ...(sequence === undefined ? [] : number(1, sequence)),
            ...(arrive ? nested(2, number(2, unix(arrive, day))) : []),
            ...(depart ? nested(3, number(2, unix(depart, day))) : []),
            ...(stop === undefined ? [] : text(4, stop)),
            ...number(5, skipped ? 1 : 0),
          ]),
        ),
      ]),
    ]),
  );
  return feed(madeAt, entities, day);
}
