import { readFields } from '../protobuf.ts';
import { toGtfsDate } from '../schedule/service-day.ts';

/** The parts of a GTFS-realtime feed that its kinds share. Field numbers are those of gtfs-realtime.proto. */

export type TripDescriptor = {
  /** The timetable's trip id, except on extra trips, which the timetable does not have. */
  readonly id: string;
  /** Service date, as `toGtfsDate` writes it. */
  readonly date: number;
  readonly route: string;
  readonly relationship: number;
};

/** Calls `visit` with the part of each entity that has number `kind`, and returns when the feed was made, in Unix seconds. */
export function readFeed(feed: Uint8Array, kind: number, visit: (message: Uint8Array) => void): number {
  let at = 0;
  readFields(feed, (field, _value, message) => {
    if (!message) return;
    if (field === 1) readFields(message, (header, value) => void (header === 3 && (at = value)));
    if (field === 2) readFields(message, (part, _v, content) => void (part === kind && content && visit(content)));
  });
  if (at === 0) throw new Error('the live feed has no timestamp');
  return at;
}

export function readTripDescriptor(message: Uint8Array): TripDescriptor {
  let id = '';
  let date = 0;
  let route = '';
  let relationship = 0;
  readFields(message, (field, value, text) => {
    if (field === 1 && text) id = readText(text);
    if (field === 3 && text) {
      const raw = readText(text);
      if (/^\d{8}$/.test(raw)) date = Number(raw);
    }
    if (field === 4) relationship = value;
    if (field === 5 && text) route = readText(text);
  });
  return { id, date, route, relationship };
}

export const readText = (bytes: Uint8Array) => Buffer.from(bytes).toString('utf8');

/**
 * One run of a trip on one date, which is what a rider means by "my bus". The tools hand it out so that a departure or a
 * ride can be matched with a vehicle. The timetable's trip id alone is not enough, because it repeats every day.
 */
export const tripRun = (date: number, gtfsId: string) => `${date}:${gtfsId}`;

/** Service date (YYYYMMDD) in Ottawa time for a Unix timestamp in seconds. */
export function gtfsDateAt(epochSeconds: number, timeZone = 'America/Toronto'): number {
  return toGtfsDate(Temporal.Instant.fromEpochMilliseconds(epochSeconds * 1000).toZonedDateTimeISO(timeZone).toPlainDate());
}
