import { distanceMeters, flatAround, type LatLon } from '../geo.ts';
import { isSameTrip } from '../live/own-trip.ts';
import type { LiveBus } from '../live/vehicles.ts';
import type { Schedule, TripShape, TripTimes } from '../schedule/schedule.ts';
import { serviceDayOrigin, toGtfsDate } from '../schedule/service-day.ts';
import { hourOf, type ReliabilityHistory } from './history.ts';

export const NEAR_METRES = 50;
export const MAX_OFF_SHAPE_METRES = 150;
export const MAX_INTERPOLATION_GAP_SECONDS = 180;

const routeOrder = new Intl.Collator('en', { numeric: true });
const round = (share: number) => Math.round(share * 1000) / 1000;

export type ShapeSample = { readonly seenAt: number; readonly metres: number };

export function shapeSegmentStarts(shape: readonly LatLon[]): number[] {
  const starts = [0];
  for (let i = 1; i < shape.length; i++) starts.push(starts[i - 1]! + distanceMeters(shape[i - 1]!, shape[i]!));
  return starts;
}

/** Projects `point` onto `shape`, returning metres along the shape and perpendicular distance in metres. */
export function projectOntoShape(
  point: LatLon,
  shape: readonly LatLon[],
  segmentStarts = shapeSegmentStarts(shape),
  minMetres?: number,
): { readonly metres: number; readonly distance: number } | null {
  if (shape.length < 2) return null;
  const flat = flatAround(point);
  let best: { readonly metres: number; readonly distance: number } | null = null;
  let bestForward: { readonly metres: number; readonly distance: number } | null = null;
  for (let i = 0; i < shape.length - 1; i++) {
    const { distance, share } = flat.toSegment(shape[i]!, shape[i + 1]!);
    const metres = segmentStarts[i]! + share * (segmentStarts[i + 1]! - segmentStarts[i]!);
    if (best === null || distance < best.distance) best = { metres, distance };
    if (minMetres !== undefined && metres >= minMetres - 50 && (bestForward === null || distance < bestForward.distance)) {
      bestForward = { metres, distance };
    }
  }
  if (bestForward !== null && bestForward.distance <= MAX_OFF_SHAPE_METRES) return bestForward;
  return best;
}

/** Estimates when the vehicle passed `stopMetres` by interpolating between consecutive straddling samples. */
export function interpolateStopArrival(samples: readonly ShapeSample[], stopMetres: number): number | null {
  if (samples.length < 2) return null;
  const sorted = [...samples].sort((a, b) => a.seenAt - b.seenAt);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const next = sorted[i]!;
    if (next.seenAt - prev.seenAt > MAX_INTERPOLATION_GAP_SECONDS) continue;
    if (prev.metres <= stopMetres && stopMetres <= next.metres) {
      if (next.metres === prev.metres) return prev.seenAt;
      const share = (stopMetres - prev.metres) / (next.metres - prev.metres);
      return prev.seenAt + share * (next.seenAt - prev.seenAt);
    }
  }
  return null;
}

export type MethodMetrics = {
  readonly matchedObservations: number;
  readonly unmatchedShare: number | null;
  readonly medianAbsSeconds: number | null;
  readonly within60: number | null;
  readonly over180: number | null;
};

export type ValidationMetrics = MethodMetrics & {
  readonly recordedObservations: number;
  readonly unmatchedObservations: number;
  readonly near50m: MethodMetrics;
};

export type RouteValidation = ValidationMetrics & { readonly route: string };
export type HourValidation = ValidationMetrics & { readonly hour: number };

export type ValidationReport = ValidationMetrics & {
  readonly byRoute: readonly RouteValidation[];
  readonly byHour: readonly HourValidation[];
};

type CachedShape = { readonly shape: TripShape; readonly segmentStarts: number[] };

type Bucket = {
  recorded: number;
  primaryDiffs: number[];
  near50mDiffs: number[];
};

const emptyBucket = (): Bucket => ({ recorded: 0, primaryDiffs: [], near50mDiffs: [] });

function summarizeDiffs(recorded: number, diffs: readonly number[]): MethodMetrics {
  const matchedObservations = diffs.length;
  const unmatchedShare = recorded === 0 ? null : round((recorded - matchedObservations) / recorded);
  if (matchedObservations === 0) {
    return { matchedObservations: 0, unmatchedShare, medianAbsSeconds: null, within60: null, over180: null };
  }
  const sorted = [...diffs].sort((a, b) => a - b);
  return {
    matchedObservations,
    unmatchedShare,
    medianAbsSeconds: Math.round(sorted[Math.ceil(sorted.length / 2) - 1]!),
    within60: round(diffs.filter((d) => d <= 60).length / matchedObservations),
    over180: round(diffs.filter((d) => d > 180).length / matchedObservations),
  };
}

function toMetrics(bucket: Bucket): ValidationMetrics {
  const primary = summarizeDiffs(bucket.recorded, bucket.primaryDiffs);
  return {
    recordedObservations: bucket.recorded,
    ...primary,
    unmatchedObservations: bucket.recorded - primary.matchedObservations,
    near50m: summarizeDiffs(bucket.recorded, bucket.near50mDiffs),
  };
}

export type ValidationTracker = {
  observe(buses: readonly LiveBus[]): void;
  report(history: ReliabilityHistory, window?: { readonly startSec: number; readonly endSec: number }): ValidationReport;
};

export type ValidationSchedule = Pick<Schedule, 'timezone' | 'stop' | 'tripTimes'> & {
  readonly tripShape?: Schedule['tripShape'] | undefined;
};

export function createValidationTracker(schedule: ValidationSchedule): ValidationTracker {
  const near50mArrivals = new Map<string, number>();
  const shapeSamples = new Map<string, ShapeSample[]>();
  const seenDates = new Set<number>();
  const timesCache = new Map<string, TripTimes | null>();
  const shapeCache = new Map<string, CachedShape | null>();

  const getTimes = (tripId: string) => {
    let found = timesCache.get(tripId);
    if (found === undefined) timesCache.set(tripId, (found = schedule.tripTimes(tripId)));
    return found;
  };
  const getShape = (tripId: string) => {
    let found = shapeCache.get(tripId);
    if (found === undefined) {
      const shape = schedule.tripShape?.(tripId) ?? null;
      found = shape ? { shape, segmentStarts: shapeSegmentStarts(shape.points) } : null;
      shapeCache.set(tripId, found);
    }
    return found;
  };

  const originCache = new Map<number, number>();
  const getOrigin = (date: number) => {
    let origin = originCache.get(date);
    if (origin === undefined) {
      const plainDate = Temporal.PlainDate.from({ year: Math.floor(date / 10_000), month: Math.floor(date / 100) % 100, day: date % 100 });
      origin = serviceDayOrigin(plainDate, schedule.timezone).epochMilliseconds / 1000;
      originCache.set(date, origin);
    }
    return origin;
  };

  return {
    observe(buses) {
      for (const bus of buses) {
        const times = getTimes(bus.trip.liveId);
        if (!times || times.agency !== 'oc-transpo' || times.mode !== 'bus' || !isSameTrip(times, bus.trip.route)) continue;
        seenDates.add(bus.trip.date);
        const tripKey = `${bus.trip.date}:${bus.trip.liveId}`;

        const origin = getOrigin(bus.trip.date);
        const nearby: { sequence: number; stop: string; diff: number }[] = [];
        for (const [sequence, call] of times.calls) {
          if (!call.stop) continue;
          const stop = schedule.stop(call.stop);
          if (!stop) continue;
          if (distanceMeters(bus.location, stop.location) > NEAR_METRES) continue;
          const diff = Math.abs(bus.seenAt - (origin + call.arrive));
          if (diff <= 30 * 60) nearby.push({ sequence, stop: call.stop, diff });
        }
        if (nearby.length > 0) {
          nearby.sort((a, b) => a.diff - b.diff);
          const matchedStops = new Set<string>();
          for (const { sequence, stop } of nearby) {
            if (matchedStops.has(stop)) continue;
            matchedStops.add(stop);
            const key = `${tripKey}:${sequence}`;
            const prev = near50mArrivals.get(key);
            if (prev === undefined || bus.seenAt < prev) near50mArrivals.set(key, bus.seenAt);
          }
        }

        const cachedShape = getShape(bus.trip.liveId);
        if (cachedShape) {
          const samples = shapeSamples.get(tripKey) ?? [];
          if (!samples.some((sample) => sample.seenAt === bus.seenAt)) {
            let insertAt = samples.length;
            while (insertAt > 0 && samples[insertAt - 1]!.seenAt > bus.seenAt) insertAt -= 1;
            const prevMetres = insertAt > 0 ? samples[insertAt - 1]!.metres : undefined;
            const projected = projectOntoShape(bus.location, cachedShape.shape.points, cachedShape.segmentStarts, prevMetres);
            if (projected && projected.distance <= MAX_OFF_SHAPE_METRES) {
              samples.splice(insertAt, 0, { seenAt: bus.seenAt, metres: projected.metres });
              shapeSamples.set(tripKey, samples);
            }
          }
        }
      }
    },

    report(history, window) {
      const dates = new Set(seenDates);
      if (window) {
        const startDay = Temporal.Instant.fromEpochMilliseconds(window.startSec * 1000).toZonedDateTimeISO(schedule.timezone).toPlainDate().subtract({ days: 1 });
        const endDay = Temporal.Instant.fromEpochMilliseconds(window.endSec * 1000).toZonedDateTimeISO(schedule.timezone).toPlainDate();
        for (let d = startDay; Temporal.PlainDate.compare(d, endDay) <= 0; d = d.add({ days: 1 })) dates.add(toGtfsDate(d));
      }

      const interpolatedCache = new Map<string, Map<number, number>>();
      for (const [tripKey, samples] of shapeSamples) {
        const tripId = tripKey.slice(tripKey.indexOf(':') + 1);
        const cachedShape = getShape(tripId);
        if (!cachedShape) continue;
        const map = new Map<number, number>();
        for (const [sequence, stopMetres] of cachedShape.shape.stopMetres) {
          const arrival = interpolateStopArrival(samples, stopMetres);
          if (arrival !== null) map.set(sequence, arrival);
        }
        interpolatedCache.set(tripKey, map);
      }

      const overall = emptyBucket();
      const byRoute = new Map<string, Bucket>();
      const byHour = new Map<number, Bucket>();
      const getRoute = (route: string) => {
        let bucket = byRoute.get(route);
        if (!bucket) byRoute.set(route, (bucket = emptyBucket()));
        return bucket;
      };
      const getHour = (hour: number) => {
        let bucket = byHour.get(hour);
        if (!bucket) byHour.set(hour, (bucket = emptyBucket()));
        return bucket;
      };

      for (const date of dates) {
        const plainDate = Temporal.PlainDate.from({ year: Math.floor(date / 10_000), month: Math.floor(date / 100) % 100, day: date % 100 });
        const origin = serviceDayOrigin(plainDate, schedule.timezone).epochMilliseconds / 1000;
        for (const trip of history.observationsOn(date)) {
          if (trip.agency !== 'oc-transpo') continue;
          const tripKey = `${date}:${trip.trip}`;
          const interpolatedBySeq = interpolatedCache.get(tripKey);
          for (const obs of trip.observations) {
            const passage = origin + obs.scheduled + obs.delay;
            if (window && (passage < window.startSec || passage > window.endSec)) continue;
            const obsKey = `${tripKey}:${obs.sequence}`;
            const near = near50mArrivals.get(obsKey);
            const interpolated = interpolatedBySeq?.get(obs.sequence);
            const measured = interpolated ?? near;
            const scheduledUnix = origin + obs.scheduled;

            for (const bucket of [overall, getRoute(trip.route), getHour(hourOf(obs.scheduled))]) {
              bucket.recorded += 1;
              if (measured !== undefined) bucket.primaryDiffs.push(Math.abs(obs.delay - (measured - scheduledUnix)));
              if (near !== undefined) bucket.near50mDiffs.push(Math.abs(obs.delay - (near - scheduledUnix)));
            }
          }
        }
      }

      return {
        ...toMetrics(overall),
        byRoute: [...byRoute.entries()]
          .sort(([a], [b]) => routeOrder.compare(a, b))
          .map(([route, bucket]) => ({ route, ...toMetrics(bucket) })),
        byHour: [...byHour.entries()]
          .sort(([a], [b]) => a - b)
          .map(([hour, bucket]) => ({ hour, ...toMetrics(bucket) })),
      };
    },
  };
}
