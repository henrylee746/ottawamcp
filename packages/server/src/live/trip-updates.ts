import { readFields } from '../protobuf.ts';
import { readFeed, readText, readTripDescriptor, type TripDescriptor } from './feed-message.ts';

/** Predicted times in Unix seconds. A feed often gives only one of them. */
export type LiveCall = { readonly arrive: number | null; readonly depart: number | null; readonly skipped: boolean };
export type LiveTrip =
  | { readonly kind: 'cancelled'; readonly route?: string }
  /** `calls` is keyed by the timetable's stop sequence; `byStop` holds calls in feed order keyed by stop id when the feed omits stop_sequence. */
  | {
      readonly kind: 'running';
      readonly route?: string;
      readonly calls: ReadonlyMap<number, LiveCall>;
      readonly byStop?: ReadonlyMap<string, readonly LiveCall[]>;
      readonly feedAt?: number;
    };

/** A trip that is not in the timetable, so its stops are named by their stop id in live data, with predicted times in Unix seconds. */
export type ExtraTrip = { readonly trip: TripDescriptor; readonly calls: readonly { readonly stop: string; readonly at: number }[] };

export type LiveTrips = {
  /** When the feed was made, in Unix seconds. */
  readonly at: number;
  /** Trips by service date (as `toGtfsDate` writes it), then by the timetable's trip id. */
  readonly byDate: ReadonlyMap<number, ReadonlyMap<string, LiveTrip>>;
  readonly extras: readonly ExtraTrip[];
};

export type ReadTripUpdatesOptions = {
  /** Service date (YYYYMMDD) to use when a TripDescriptor omits start_date (as STO's feed does). */
  readonly defaultDate?: (feedMadeAt: number) => number;
  /** Store scheduled trips that omit start_date under date 0 so the timetable matches them to the active service day. */
  readonly allowUndated?: boolean;
};

const TRIP_UPDATE = 3;
const TRIP_ADDED = 1;
const TRIP_CANCELED = 3;
const TRIP_DELETED = 7;
const TRIP_NEW = 8;
const STOP_SKIPPED = 1;
const STOP_NO_DATA = 2;

/** Reads a GTFS-realtime TripUpdates feed. */
export function readTripUpdates(feed: Uint8Array, options?: ReadTripUpdatesOptions): LiveTrips {
  const byDate = new Map<number, Map<string, LiveTrip>>();
  const extras: ExtraTrip[] = [];
  const entries: { readonly trip: TripDescriptor; readonly calls: readonly Call[] }[] = [];
  const at = readFeed(feed, TRIP_UPDATE, (update) => {
    let trip: TripDescriptor | null = null;
    const calls: Call[] = [];
    readFields(update, (field, _value, message) => {
      if (field === 1 && message) trip = readTripDescriptor(message);
      const call = field === 2 && message && readCall(message);
      if (call) calls.push(call);
    });
    if (trip) entries.push({ trip, calls });
  });
  const fallbackDate = options?.defaultDate?.(at) ?? 0;
  for (const { trip, calls } of entries) {
    const isExtra = trip.relationship === TRIP_ADDED || trip.relationship === TRIP_NEW;
    const dated = trip.date === 0 && (isExtra || !options?.allowUndated) ? { ...trip, date: fallbackDate } : trip;
    add(dated, calls);
  }
  return { at, byDate, extras };

  function add(trip: TripDescriptor, calls: readonly Call[]) {
    const { liveId, date, route, relationship } = trip;
    if (liveId === '') return;
    if (relationship === TRIP_ADDED || relationship === TRIP_NEW) {
      if (date === 0) return;
      const stops = calls.flatMap(({ stop, depart, arrive, skipped }) => {
        const at = depart ?? arrive;
        return stop !== null && at !== null && !skipped ? [{ stop, at }] : [];
      });
      extras.push({ trip, calls: stops });
      return;
    }
    if (date === 0 && !options?.allowUndated) return;
    const cancelled = relationship === TRIP_CANCELED || relationship === TRIP_DELETED;
    const bySequence = new Map(calls.flatMap(({ sequence, ...call }) => (sequence === null ? [] : [[sequence, call] as const])));
    const byStop = new Map<string, LiveCall[]>();
    for (const { sequence, stop, ...call } of calls) {
      if (sequence !== null || stop === null) continue;
      let list = byStop.get(stop);
      if (!list) byStop.set(stop, (list = []));
      list.push(call);
    }
    const trips = byDate.get(date) ?? new Map<string, LiveTrip>();
    const liveTrip: LiveTrip = cancelled
      ? { kind: 'cancelled', route }
      : byStop.size > 0
        ? { kind: 'running', route, calls: bySequence, byStop }
        : { kind: 'running', route, calls: bySequence };
    byDate.set(date, trips.set(liveId, liveTrip));
  }
}

/** A stop is named by its sequence in the timetable, or by its stop id on an extra trip. */
type Call = LiveCall & { readonly sequence: number | null; readonly stop: string | null };

function readCall(message: Uint8Array): Call | null {
  let sequence: number | null = null;
  let stop: string | null = null;
  let arrive: number | null = null;
  let depart: number | null = null;
  let relationship = 0;
  readFields(message, (field, value, nested) => {
    if (field === 1) sequence = value;
    if (field === 2 && nested) arrive = readTime(nested);
    if (field === 3 && nested) depart = readTime(nested);
    if (field === 4 && nested) stop = readText(nested);
    if (field === 5) relationship = value;
  });
  if (relationship === STOP_NO_DATA) return null;
  return { sequence, stop, arrive, depart, skipped: relationship === STOP_SKIPPED };
}

/** OC Transpo always gives absolute times, so a prediction with only a delay is not read. */
function readTime(event: Uint8Array): number | null {
  let time: number | null = null;
  readFields(event, (field, value) => void (field === 2 && (time = value)));
  return time;
}
