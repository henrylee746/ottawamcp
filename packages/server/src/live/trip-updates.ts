import { readFields } from '../protobuf.ts';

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

const TRIP_CANCELED = 3;
const TRIP_DELETED = 7;
const STOP_SKIPPED = 1;
const STOP_NO_DATA = 2;

/** Reads a GTFS-realtime TripUpdates feed. Field numbers are those of gtfs-realtime.proto. */
export function readTripUpdates(feed: Uint8Array): LiveTrips {
  let at = 0;
  const byDate = new Map<number, Map<string, LiveTrip>>();
  readFields(feed, (field, _value, message) => {
    if (!message) return;
    if (field === 1) readFields(message, (kind, value) => void (kind === 3 && (at = value)));
    if (field !== 2) return;
    readFields(message, (kind, _v, update) => {
      if (kind !== 3 || !update) return;
      const { id, date, trip } = readTripUpdate(update);
      if (id === '' || date === 0) return;
      const trips = byDate.get(date);
      if (trips) trips.set(id, trip);
      else byDate.set(date, new Map([[id, trip]]));
    });
  });
  if (at === 0) throw new Error('the live feed has no timestamp');
  return { at, byDate };
}

function readTripUpdate(update: Uint8Array): { id: string; date: number; trip: LiveTrip } {
  let id = '';
  let date = 0;
  let cancelled = false;
  const calls = new Map<number, LiveCall>();
  readFields(update, (field, _value, message) => {
    if (!message) return;
    if (field === 1) {
      readFields(message, (kind, value, text) => {
        if (kind === 1 && text) id = Buffer.from(text).toString('utf8');
        if (kind === 3 && text) date = Number(Buffer.from(text).toString('utf8'));
        if (kind === 4) cancelled = value === TRIP_CANCELED || value === TRIP_DELETED;
      });
    }
    if (field === 2) readCall(message, calls);
  });
  return { id, date, trip: cancelled ? { kind: 'cancelled' } : { kind: 'running', calls } };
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
