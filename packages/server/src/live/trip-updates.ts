import { readFields } from '../protobuf.ts';
import { readFeed, readTripDescriptor, type TripDescriptor } from './feed-message.ts';

/** Predicted times in Unix seconds. A feed often gives only one of them. */
export type LiveCall = { readonly arrive: number | null; readonly depart: number | null; readonly skipped: boolean };
export type LiveTrip =
  | { readonly kind: 'cancelled' }
  /** `calls` is keyed by the timetable's stop sequence. */
  | { readonly kind: 'running'; readonly calls: ReadonlyMap<number, LiveCall> };

export type LiveTrips = {
  /** When the feed was made, in Unix seconds. */
  readonly at: number;
  /** Trips by service date (as `toGtfsDate` writes it), then by the timetable's trip id. */
  readonly byDate: ReadonlyMap<number, ReadonlyMap<string, LiveTrip>>;
};

const TRIP_UPDATE = 3;
const TRIP_CANCELED = 3;
const TRIP_DELETED = 7;
const STOP_SKIPPED = 1;
const STOP_NO_DATA = 2;

/** Reads a GTFS-realtime TripUpdates feed. */
export function readTripUpdates(feed: Uint8Array): LiveTrips {
  const byDate = new Map<number, Map<string, LiveTrip>>();
  const at = readFeed(feed, TRIP_UPDATE, (update) => {
    let trip: TripDescriptor | null = null;
    const calls = new Map<number, LiveCall>();
    readFields(update, (field, _value, message) => {
      if (field === 1 && message) trip = readTripDescriptor(message);
      if (field === 2 && message) readCall(message, calls);
    });
    if (trip) add(trip, calls);
  });
  return { at, byDate };

  function add({ id, date, relationship }: TripDescriptor, calls: ReadonlyMap<number, LiveCall>) {
    if (id === '' || date === 0) return;
    const cancelled = relationship === TRIP_CANCELED || relationship === TRIP_DELETED;
    const trips = byDate.get(date) ?? new Map<string, LiveTrip>();
    byDate.set(date, trips.set(id, cancelled ? { kind: 'cancelled' } : { kind: 'running', calls }));
  }
}

function readCall(message: Uint8Array, calls: Map<number, LiveCall>): void {
  let sequence: number | null = null;
  let arrive: number | null = null;
  let depart: number | null = null;
  let relationship = 0;
  readFields(message, (field, value, event) => {
    if (field === 1) sequence = value;
    if (field === 2 && event) arrive = readTime(event);
    if (field === 3 && event) depart = readTime(event);
    if (field === 5) relationship = value;
  });
  if (sequence === null || relationship === STOP_NO_DATA) return;
  calls.set(sequence, { arrive, depart, skipped: relationship === STOP_SKIPPED });
}

/** OC Transpo always gives absolute times, so a prediction with only a delay is not read. */
function readTime(event: Uint8Array): number | null {
  let time: number | null = null;
  readFields(event, (field, value) => void (field === 2 && (time = value)));
  return time;
}
