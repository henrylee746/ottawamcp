/**
 * The analysis behind `check-sto-feed.ts`. It runs the production recorder over the STO trip feed and uses the vehicle
 * positions as a second, independent account of when each bus passed each stop.
 */
import { matchByStop } from '../src/live/predict.ts';
import type { LiveCall, LiveTrips } from '../src/live/trip-updates.ts';
import type { LiveBus } from '../src/live/vehicles.ts';
import type { ReliabilityHistory } from '../src/reliability/history.ts';
import { createRecorder } from '../src/reliability/recorder.ts';
import { interpolateStopArrival, MAX_INTERPOLATION_GAP_SECONDS, MAX_OFF_SHAPE_METRES, NEAR_METRES, projectOntoShape, shapeSegmentStarts, type ShapeSample } from '../src/reliability/validate.ts';
import type { Schedule, TripTimes } from '../src/schedule/schedule.ts';
import { serviceDayOrigin, toGtfsDate, fromGtfsDate } from '../src/schedule/service-day.ts';

/** A passage this close to either end of the run is not judged: the recorder had no chance to see all of it. */
const EDGE_SECONDS = 2 * 60;
/** The recorder's own limits, repeated here to say why it dropped a stop. */
const PASSED_WITHIN_SECONDS = 3 * 60;
const STALE_SECONDS = 15 * 60;

export type CheckSchedule = Pick<Schedule, 'timezone' | 'tripTimes' | 'tripShape' | 'dayType'>;

/**
 * Why a stop that a bus passed has, or has not, an observation.
 * `neverInFeed`: no update ever named it. `noTime`: named, never with a predicted time. `staleInFeed`: still listed more
 * than 15 minutes after its predicted time, so the recorder dropped it. `stillInFeed`: still listed at the end of the run.
 * `leftEarly`: left the feed while the bus was predicted over 3 minutes away. `other`: none of these.
 */
export type Fate = 'recorded' | 'neverInFeed' | 'noTime' | 'staleInFeed' | 'stillInFeed' | 'leftEarly' | 'other';

type Seen = { timed: boolean; dueAt: number; feedAt: number; reading: number };

export type StoCheckReport = {
  readonly readings: number;
  readonly trips: number;
  readonly feed: {
    /** Median over trip updates of stops named ÷ stops scheduled. */
    readonly medianShareOfStopsListed: number | null;
    readonly calls: number;
    readonly withSequence: number;
    readonly withoutTime: number;
    /** Calls whose predicted time was more than 1 minute before the feed was made. */
    readonly over1MinutePast: number;
    readonly over15MinutesPast: number;
  };
  /** Stops the vehicle positions show a bus passing during the run, by what the recorder did with them. */
  readonly passedStops: { readonly total: number; readonly fates: Readonly<Record<Fate, number>> };
  /** Recorded delay minus measured delay, in seconds. Positive means the record says later than the bus was. */
  readonly accuracy: {
    readonly compared: number;
    readonly medianSignedSeconds: number | null;
    readonly medianAbsSeconds: number | null;
    readonly within60: number | null;
    readonly over180: number | null;
    /** Shares of the compared stops, by the `reliability` tool's bands: early over 60 s, late over 300 s. */
    readonly recorded: Bands;
    readonly measured: Bands;
    readonly bandDisagreement: number | null;
  };
  /** Trips with vehicle positions but no shape in the timetable, so no passage can be measured. */
  readonly tripsWithoutShape: number;
};

type Bands = { readonly early: number | null; readonly onTime: number | null; readonly late: number | null };

const round = (value: number) => Math.round(value * 1000) / 1000;
const share = (n: number, of: number) => (of === 0 ? null : round(n / of));
const median = (values: readonly number[]) => (values.length === 0 ? null : [...values].sort((a, b) => a - b)[Math.ceil(values.length / 2) - 1]!);
const bandOf = (delay: number) => (delay < -60 ? 'early' : delay > 300 ? 'late' : 'onTime');

function bands(delays: readonly number[]): Bands {
  const of = (band: ReturnType<typeof bandOf>) => share(delays.filter((delay) => bandOf(delay) === band).length, delays.length);
  return { early: of('early'), onTime: of('onTime'), late: of('late') };
}

/**
 * When the bus left its first stop. A waiting bus is seen there again and again, so interpolation would give the first
 * sighting. This takes the middle of the gap between the last sighting at the stop and the first one beyond it. Null when
 * the bus was not seen on both sides.
 */
export function departureFrom(samples: readonly ShapeSample[], stopMetres: number): number | null {
  const sorted = [...samples].sort((a, b) => a.seenAt - b.seenAt);
  const beyond = sorted.findIndex((sample) => sample.metres > stopMetres + NEAR_METRES);
  if (beyond < 1) return null;
  const at = sorted[beyond - 1]!;
  const away = sorted[beyond]!;
  return away.seenAt - at.seenAt > MAX_INTERPOLATION_GAP_SECONDS ? null : (at.seenAt + away.seenAt) / 2;
}

export function createStoCheck(schedule: CheckSchedule, history: ReliabilityHistory) {
  const recorder = createRecorder({ history });
  const timesCache = new Map<string, TripTimes | null>();
  const timesOf = (trip: string) => {
    let times = timesCache.get(trip);
    if (times === undefined) timesCache.set(trip, (times = schedule.tripTimes(trip)));
    return times;
  };
  const shapes = new Map<string, { stopMetres: ReadonlyMap<number, number>; samples: ShapeSample[]; points: Parameters<typeof shapeSegmentStarts>[0]; starts: number[] } | null>();
  const seen = new Map<string, Seen>();
  const dates = new Set<number>();
  const listedShares: number[] = [];
  const counts = { calls: 0, withSequence: 0, withoutTime: 0, over1MinutePast: 0, over15MinutesPast: 0 };
  let readings = 0;
  let lastFeedAt = Number.NEGATIVE_INFINITY;
  let first: number | null = null;
  let last = 0;

  /** The calls of one update by stop sequence, matched as the recorder matches them. */
  function resolve(times: TripTimes, calls: ReadonlyMap<number, LiveCall>, byStop: ReadonlyMap<string, readonly LiveCall[]> | undefined, feedAt: number) {
    const resolved = new Map(calls);
    if (!byStop) return resolved;
    const today = Temporal.Instant.fromEpochMilliseconds(feedAt * 1000).toZonedDateTimeISO(schedule.timezone).toPlainDate();
    // STO gives no service date, so the one whose timetable lies nearest the predictions is taken.
    const predicted = [...byStop.values()].flat().flatMap((call) => call.depart ?? call.arrive ?? []);
    const middle = median(predicted) ?? feedAt;
    const departs = [...times.calls.values()].map((call) => call.depart);
    const offset = (Math.min(...departs) + Math.max(...departs)) / 2;
    const origin = [today.subtract({ days: 1 }), today, today.add({ days: 1 })]
      .map((date) => serviceDayOrigin(date, schedule.timezone).epochMilliseconds / 1000)
      .sort((a, b) => Math.abs(middle - a - offset) - Math.abs(middle - b - offset))[0]!;
    dates.add(toGtfsDate(today));
    dates.add(toGtfsDate(today.subtract({ days: 1 })));
    const sorted = [...times.calls].sort(([a], [b]) => a - b);
    const scheduled = {
      sequence: sorted.map(([sequence]) => sequence),
      stopId: sorted.map(([, call]) => call.stopId ?? ''),
      arrive: sorted.map(([, call]) => origin + call.arrive),
      depart: sorted.map(([, call]) => origin + call.depart),
    };
    for (const [position, call] of matchByStop(scheduled, byStop)) {
      const sequence = scheduled.sequence[position]!;
      if (!resolved.has(sequence)) resolved.set(sequence, call);
    }
    return resolved;
  }

  return {
    trips(feed: LiveTrips, now: Temporal.Instant) {
      recorder.observe(feed, schedule, now);
      // A cached copy read twice says nothing new about the feed.
      if (feed.at <= lastFeedAt) return;
      lastFeedAt = feed.at;
      readings += 1;
      first ??= feed.at;
      last = feed.at;
      for (const trips of feed.byDate.values()) {
        for (const [trip, update] of trips) {
          if (update.kind !== 'running') continue;
          const listed = [...update.calls.values(), ...[...(update.byStop?.values() ?? [])].flat()];
          counts.calls += listed.length;
          counts.withSequence += update.calls.size;
          for (const call of listed) {
            const due = call.depart ?? call.arrive;
            if (due === null) counts.withoutTime += 1;
            else {
              if (due < feed.at - 60) counts.over1MinutePast += 1;
              if (due < feed.at - STALE_SECONDS) counts.over15MinutesPast += 1;
            }
          }
          const times = timesOf(trip);
          if (!times || times.calls.size === 0) continue;
          listedShares.push(Math.min(1, listed.length / times.calls.size));
          for (const [sequence, call] of resolve(times, update.calls, update.byStop, feed.at)) {
            const key = `${trip}:${sequence}`;
            const before = seen.get(key);
            const due = call.depart ?? call.arrive;
            seen.set(key, {
              timed: (before?.timed ?? false) || due !== null,
              dueAt: due ?? before?.dueAt ?? Number.NaN,
              feedAt: feed.at,
              reading: readings,
            });
          }
        }
      }
    },

    buses(buses: readonly LiveBus[]) {
      for (const bus of buses) {
        const times = timesOf(bus.trip.liveId);
        if (!times || times.agency !== 'sto' || times.mode !== 'bus') continue;
        let shape = shapes.get(bus.trip.liveId);
        if (shape === undefined) {
          const found = schedule.tripShape(bus.trip.liveId);
          shape = found ? { stopMetres: found.stopMetres, points: found.points, starts: shapeSegmentStarts(found.points), samples: [] } : null;
          shapes.set(bus.trip.liveId, shape);
        }
        if (!shape || shape.samples.some((sample) => sample.seenAt === bus.seenAt)) continue;
        const projected = projectOntoShape(bus.location, shape.points, shape.starts, shape.samples.at(-1)?.metres);
        if (projected && projected.distance <= MAX_OFF_SHAPE_METRES) shape.samples.push({ seenAt: bus.seenAt, metres: projected.metres });
      }
    },

    report(): StoCheckReport {
      const recorded = new Map<string, { date: number; scheduled: number; delay: number }>();
      for (const date of dates) {
        for (const trip of history.observationsOn(date)) {
          for (const { sequence, scheduled, delay } of trip.observations) recorded.set(`${trip.trip}:${sequence}`, { date, scheduled, delay });
        }
      }
      const fates: Record<Fate, number> = { recorded: 0, neverInFeed: 0, noTime: 0, staleInFeed: 0, stillInFeed: 0, leftEarly: 0, other: 0 };
      const pairs: { recorded: number; measured: number }[] = [];
      let total = 0;
      for (const [trip, shape] of shapes) {
        if (!shape || first === null) continue;
        const firstStop = Math.min(...shape.stopMetres.keys());
        for (const [sequence, metres] of shape.stopMetres) {
          const passedAt = (sequence === firstStop ? departureFrom : interpolateStopArrival)(shape.samples, metres);
          if (passedAt === null || passedAt < first + EDGE_SECONDS || passedAt > last - EDGE_SECONDS) continue;
          total += 1;
          const key = `${trip}:${sequence}`;
          const observation = recorded.get(key);
          if (observation) {
            fates.recorded += 1;
            const origin = serviceDayOrigin(fromGtfsDate(observation.date), schedule.timezone).epochMilliseconds / 1000;
            pairs.push({ recorded: observation.delay, measured: passedAt - (origin + observation.scheduled) });
            continue;
          }
          const stop = seen.get(key);
          if (!stop) fates.neverInFeed += 1;
          else if (!stop.timed) fates.noTime += 1;
          else if (stop.reading === readings) fates[stop.dueAt < stop.feedAt - STALE_SECONDS ? 'staleInFeed' : 'stillInFeed'] += 1;
          else if (stop.feedAt - stop.dueAt > STALE_SECONDS) fates.staleInFeed += 1;
          else if (stop.dueAt - stop.feedAt > PASSED_WITHIN_SECONDS) fates.leftEarly += 1;
          else fates.other += 1;
        }
      }
      const errors = pairs.map((pair) => pair.recorded - pair.measured);
      const absolute = errors.map(Math.abs);
      const rounded = (value: number | null) => (value === null ? null : Math.round(value));
      return {
        readings,
        trips: new Set([...seen.keys()].map((key) => key.slice(0, key.lastIndexOf(':')))).size,
        feed: { medianShareOfStopsListed: listedShares.length === 0 ? null : round(median(listedShares)!), ...counts },
        passedStops: { total, fates },
        accuracy: {
          compared: pairs.length,
          medianSignedSeconds: rounded(median(errors)),
          medianAbsSeconds: rounded(median(absolute)),
          within60: share(absolute.filter((error) => error <= 60).length, pairs.length),
          over180: share(absolute.filter((error) => error > 180).length, pairs.length),
          recorded: bands(pairs.map((pair) => pair.recorded)),
          measured: bands(pairs.map((pair) => pair.measured)),
          bandDisagreement: share(pairs.filter((pair) => bandOf(pair.recorded) !== bandOf(pair.measured)).length, pairs.length),
        },
        tripsWithoutShape: [...shapes.values()].filter((shape) => shape === null).length,
      };
    },
  };
}
