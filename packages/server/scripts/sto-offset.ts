/**
 * The analysis behind `measure-sto-offset.ts`: why STO's past times run later than passage times measured from its
 * vehicle positions. It reads saved copies of both feeds, so it can be run again on the same data.
 */
import { gtfsDateAt, readFeed, readText, readTripDescriptor } from '../src/live/feed-message.ts';
import { readTripUpdates } from '../src/live/trip-updates.ts';
import { readFields } from '../src/protobuf.ts';
import { MAX_OFF_SHAPE_METRES, NEAR_METRES, interpolateStopArrival, projectOntoShape, shapeSegmentStarts, type ShapeSample } from '../src/reliability/validate.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { serviceDayOrigin } from '../src/schedule/service-day.ts';
import { departureFrom } from './sto-feed-check.ts';

export type Capture = { readonly file: 'trip' | 'vehicule'; readonly fetchedAt: number; readonly bytes: Uint8Array };

export type Position = {
  readonly trip: string;
  readonly lat: number;
  readonly lon: number;
  readonly seenAt: number;
  /** The stop the bus is heading to or standing at, as the feed names it. */
  readonly stopId: string | null;
};

const VEHICLE = 4;

export function readPositions(bytes: Uint8Array): { readonly at: number; readonly positions: readonly Position[] } {
  const positions: Position[] = [];
  const at = readFeed(bytes, VEHICLE, (message) => {
    let trip = '';
    let lat: number | null = null;
    let lon: number | null = null;
    let seenAt = 0;
    let stopId: string | null = null;
    readFields(message, (field, value, nested) => {
      if (field === 5) seenAt = value;
      if (!nested) return;
      if (field === 1) trip = readTripDescriptor(nested).liveId;
      if (field === 2) readFields(nested, (part, degrees) => void (part === 1 ? (lat = degrees) : part === 2 ? (lon = degrees) : null));
      if (field === 7) stopId = readText(nested);
    });
    if (trip !== '' && lat !== null && lon !== null && seenAt !== 0) positions.push({ trip: `sto:${trip}`, lat, lon, seenAt, stopId });
  });
  return { at, positions };
}

export type Spread = { readonly n: number; readonly p10: number; readonly median: number; readonly p90: number };

export function spread(values: readonly number[]): Spread | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (share: number) => Math.round(sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)]!);
  return { n: sorted.length, p10: rank(0.1), median: rank(0.5), p90: rank(0.9) };
}

/** One bus passing one stop. Times are Unix seconds. A method that could not tell is null. */
export type Passage = {
  readonly trip: string;
  readonly route: string;
  readonly stopId: string;
  readonly first: boolean;
  readonly scheduledArrive: number;
  readonly scheduledDepart: number;
  /** STO's times for the stop, as last listed. */
  readonly feedArrive: number | null;
  readonly feedDepart: number | null;
  /** From the positions against the trip's shape. */
  readonly byShape: number | null;
  /** Midway between the last position heading to this stop and the first heading to the next. */
  readonly byNextStop: number | null;
  /** When this server first fetched a position past the stop. The bus had passed by then, whatever STO's clocks say. */
  readonly seenPastAt: number | null;
};

export function passages(captures: readonly Capture[], schedule: Pick<Schedule, 'timezone' | 'tripTimes' | 'tripShape'>) {
  const listed = new Map<string, { arrive: number | null; depart: number | null }>();
  const tracks = new Map<string, Map<number, Position & { fetchedAt: number }>>();
  const feedAges: number[] = [];
  const positionAges: number[] = [];
  const headers = { trip: 0, vehicule: 0 };

  for (const capture of [...captures].sort((a, b) => a.fetchedAt - b.fetchedAt)) {
    if (capture.file === 'trip') {
      const feed = readTripUpdates(capture.bytes, { allowUndated: true, defaultDate: gtfsDateAt });
      if (feed.at <= headers.trip) continue;
      headers.trip = feed.at;
      feedAges.push(capture.fetchedAt - feed.at);
      for (const trips of feed.byDate.values()) {
        for (const [trip, update] of trips) {
          if (update.kind !== 'running') continue;
          for (const [stopId, calls] of update.byStop ?? []) {
            if (calls.length === 1) listed.set(`sto:${trip}|${stopId}`, { arrive: calls[0]!.arrive, depart: calls[0]!.depart });
          }
        }
      }
    } else {
      const feed = readPositions(capture.bytes);
      if (feed.at <= headers.vehicule) continue;
      headers.vehicule = feed.at;
      for (const position of feed.positions) {
        const track = tracks.get(position.trip) ?? new Map<number, Position & { fetchedAt: number }>();
        tracks.set(position.trip, track);
        if (track.has(position.seenAt)) continue;
        track.set(position.seenAt, { ...position, fetchedAt: capture.fetchedAt });
        positionAges.push(feed.at - position.seenAt);
      }
    }
  }

  const found: Passage[] = [];
  for (const [trip, track] of tracks) {
    const times = schedule.tripTimes(trip);
    const shape = schedule.tripShape(trip);
    if (!times || !shape) continue;
    const positions = [...track.values()].sort((a, b) => a.seenAt - b.seenAt);
    const starts = shapeSegmentStarts(shape.points);
    const samples: (ShapeSample & { fetchedAt: number })[] = [];
    for (const position of positions) {
      const projected = projectOntoShape(position, shape.points, starts, samples.at(-1)?.metres);
      if (projected && projected.distance <= MAX_OFF_SHAPE_METRES) samples.push({ seenAt: position.seenAt, metres: projected.metres, fetchedAt: position.fetchedAt });
    }
    // The service date whose first departure lies nearest the positions.
    const day = Temporal.Instant.fromEpochMilliseconds(positions[0]!.seenAt * 1000).toZonedDateTimeISO(schedule.timezone).toPlainDate();
    const origin = [day.subtract({ days: 1 }), day, day.add({ days: 1 })]
      .map((date) => serviceDayOrigin(date, schedule.timezone).epochMilliseconds / 1000)
      .sort((a, b) => Math.abs(positions[0]!.seenAt - a - times.start) - Math.abs(positions[0]!.seenAt - b - times.start))[0]!;
    const calls = [...times.calls].sort(([a], [b]) => a - b);
    calls.forEach(([sequence, call], index) => {
      const stopId = call.stopId;
      // A stop served twice by one trip cannot be told apart by its id.
      if (stopId === undefined || calls.some(([other, { stopId: id }]) => other !== sequence && id === stopId)) return;
      const metres = shape.stopMetres.get(sequence);
      const byShape = metres === undefined ? null : (index === 0 ? departureFrom : interpolateStopArrival)(samples, metres);
      const next = calls[index + 1]?.[1].stopId;
      let byNextStop: number | null = null;
      for (let i = 1; i < positions.length && next !== undefined; i++) {
        const [before, after] = [positions[i - 1]!, positions[i]!];
        if (before.stopId === stopId && after.stopId === next && after.seenAt - before.seenAt <= 120) byNextStop = (before.seenAt + after.seenAt) / 2;
      }
      if (byShape === null && byNextStop === null) return;
      const past = metres === undefined ? undefined : samples.find((sample) => sample.metres > metres + NEAR_METRES);
      const feed = listed.get(`${trip}|${stopId}`);
      found.push({
        trip,
        route: times.route,
        stopId,
        first: index === 0,
        scheduledArrive: origin + call.arrive,
        scheduledDepart: origin + call.depart,
        feedArrive: feed?.arrive ?? null,
        feedDepart: feed?.depart ?? null,
        byShape,
        byNextStop,
        seenPastAt: past?.fetchedAt ?? null,
      });
    });
  }
  return { passages: found, feedAges, positionAges };
}

export function summarise({ passages: all, feedAges, positionAges }: ReturnType<typeof passages>) {
  const middle = all.filter((passage) => !passage.first);
  const diff = (of: readonly Passage[], a: (p: Passage) => number | null, b: (p: Passage) => number | null) =>
    spread(of.flatMap((passage) => {
      const [left, right] = [a(passage), b(passage)];
      return left === null || right === null ? [] : [left - right];
    }));
  const first = all.filter((passage) => passage.first);
  return {
    /** Seconds between a feed's own timestamp and this server fetching it, and between a position and its feed. */
    feedAgeAtFetch: spread(feedAges),
    positionAgeInFeed: spread(positionAges),
    /** Without first stops. Positive: STO's time is later than the measured one. */
    feedDepartMinusShape: diff(middle, (p) => p.feedDepart, (p) => p.byShape),
    feedArriveMinusShape: diff(middle, (p) => p.feedArrive, (p) => p.byShape),
    feedDepartMinusNextStop: diff(middle, (p) => p.feedDepart, (p) => p.byNextStop),
    feedArriveMinusNextStop: diff(middle, (p) => p.feedArrive, (p) => p.byNextStop),
    nextStopMinusShape: diff(middle, (p) => p.byNextStop, (p) => p.byShape),
    feedDwell: diff(middle, (p) => p.feedDepart, (p) => p.feedArrive),
    /** Above 0 means STO's departure is later than a moment the bus had certainly passed. Only above 0 proves anything. */
    feedDepartAfterSeenPast: diff(middle, (p) => p.feedDepart, (p) => p.seenPastAt),
    /** Departures from first stops against the timetable. Buses seldom leave early. */
    firstStops: {
      feed: diff(first, (p) => p.feedDepart, (p) => p.scheduledDepart),
      measured: diff(first, (p) => p.byShape, (p) => p.scheduledDepart),
    },
  };
}
