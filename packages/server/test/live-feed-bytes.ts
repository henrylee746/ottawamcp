/** A predicted time is "08:05" on the test day, 2027-03-09. */
type Call = { sequence: number; arrive?: string; depart?: string; skipped?: boolean };
export type Update = { trip: string; date?: string; cancelled?: boolean; calls?: Call[] };

export const unix = (clock: string) => Temporal.Instant.from(`2027-03-09T${clock}-05:00`).epochMilliseconds / 1000;

function varint(value: number): number[] {
  const bytes: number[] = [];
  for (; value >= 128; value = Math.floor(value / 128)) bytes.push((value % 128) | 128);
  return [...bytes, value];
}
const number = (field: number, value: number) => [field << 3, ...varint(value)];
const nested = (field: number, bytes: readonly number[]) => [(field << 3) | 2, ...varint(bytes.length), ...bytes];
const text = (field: number, value: string) => nested(field, [...Buffer.from(value)]);

/** A GTFS-realtime TripUpdates feed, as OC Transpo would send it. */
export function liveFeedBytes(madeAt: string, updates: readonly Update[]): Uint8Array {
  const entities = updates.map(({ trip, date = '20270309', cancelled = false, calls = [] }, i) =>
    nested(2, [
      ...text(1, String(i)),
      ...nested(3, [
        ...nested(1, [...text(1, trip), ...text(3, date), ...number(4, cancelled ? 3 : 0)]),
        ...calls.flatMap(({ sequence, arrive, depart, skipped }) =>
          nested(2, [
            ...number(1, sequence),
            ...(arrive ? nested(2, number(2, unix(arrive))) : []),
            ...(depart ? nested(3, number(2, unix(depart))) : []),
            ...number(5, skipped ? 1 : 0),
          ]),
        ),
      ]),
    ]),
  );
  return Uint8Array.from([...nested(1, [...text(1, '2.0'), ...number(3, unix(madeAt))]), ...entities.flat()]);
}
