/**
 * Guesses where a bus is between its position reports (issue #221), for `measure-position-estimate.ts`.
 * Distances are metres along the trip's shape and times are Unix seconds.
 */
import { matchByStop, predict, type Calls } from '../src/live/predict.ts';
import type { LiveTrip } from '../src/live/trip-updates.ts';

/** When a trip is expected at one stop, and how far along its shape that stop is. */
export type TimelinePoint = { readonly metres: number; readonly arrive: number; readonly depart: number };

/** A position report, already placed on the shape. */
export type Fix = { readonly seenAt: number; readonly metres: number };

/**
 * The expected times at every stop that has a place on the shape, or null when the feed predicts no time for this trip.
 *
 * `predict` leaves the stops a bus has passed at about their scheduled times, which would spread a late bus over
 * stops it is already beyond. Here they are moved by as much as the first predicted stop is late.
 */
export function timeline(
  scheduled: Calls,
  trip: Extract<LiveTrip, { kind: 'running' }>,
  feedMadeAt: number,
  stopMetres: ReadonlyMap<number, number>,
): TimelinePoint[] | null {
  const predicted = predict(scheduled, trip, feedMadeAt);
  if (!predicted) return null;
  const byStop = trip.byStop ? matchByStop(scheduled, trip.byStop) : undefined;
  const sequences = Array.from(scheduled.sequence);
  const first = sequences.findIndex((sequence, position) => {
    const call = trip.calls.get(sequence) ?? byStop?.get(position);
    return call !== undefined && !call.skipped && (call.arrive !== null || call.depart !== null);
  });
  if (first === -1) return null;
  const late = predicted.arrive[first]! - scheduled.arrive[first]!;
  const points = sequences.flatMap((sequence, position) => {
    const metres = stopMetres.get(sequence);
    if (metres === undefined) return [];
    const passed = position < first;
    const at = (times: ArrayLike<number>, expected: readonly number[]) =>
      passed ? Math.min(predicted.arrive[first]!, times[position]! + late) : expected[position]!;
    return [{ metres, arrive: at(scheduled.arrive, predicted.arrive), depart: at(scheduled.depart, predicted.depart) }];
  });
  return points.length < 2 ? null : points;
}

/** Where the timeline puts the bus at `time`, moving at a steady speed between stops. */
export function metresAt(points: readonly TimelinePoint[], time: number): number {
  let previous = points[0]!;
  if (time <= previous.depart) return previous.metres;
  for (const point of points.slice(1)) {
    if (time < point.arrive) {
      const share = (time - previous.depart) / (point.arrive - previous.depart);
      return previous.metres + share * (point.metres - previous.metres);
    }
    if (time <= point.depart) return point.metres;
    previous = point;
  }
  return previous.metres;
}

/** When the timeline has the bus `metres` along. */
function timeAt(points: readonly TimelinePoint[], metres: number): number {
  let previous = points[0]!;
  if (metres <= previous.metres) return previous.depart;
  for (const point of points.slice(1)) {
    if (metres <= point.metres) {
      if (point.metres === previous.metres) return point.arrive;
      const share = (metres - previous.metres) / (point.metres - previous.metres);
      return previous.depart + share * (point.arrive - previous.depart);
    }
    previous = point;
  }
  return previous.arrive;
}

export const methods = ['dot', 'predicted', 'anchored'] as const;
export type Method = (typeof methods)[number];

/**
 * Where each method draws the bus at `time`, given its latest report:
 *
 * - `dot` leaves it at the report, as the app does today.
 * - `predicted` puts it where the predicted stop times say.
 * - `anchored` starts from the report and moves at the speed the predicted stop times give for that stretch. A bus
 *   still at its first stop waits for its predicted departure.
 *
 * None draws it behind its latest report.
 */
export function estimate(points: readonly TimelinePoint[], fix: Fix, time: number): Record<Method, number> {
  const predicted = metresAt(points, time);
  const moved = fix.metres <= points[0]!.metres ? predicted : metresAt(points, timeAt(points, fix.metres) + (time - fix.seenAt));
  return { dot: fix.metres, predicted: Math.max(fix.metres, predicted), anchored: Math.max(fix.metres, moved) };
}

/** One moment with a known position, and where each method had drawn the bus for that moment. */
export type Case = {
  readonly truth: number;
  readonly shown: Record<Method, number>;
  /** How far along each stop is. */
  readonly stops: readonly number[];
  /** Seconds between the report the methods started from and the moment they are judged at. */
  readonly age: number;
};

const NEAR_METRES = 150;
const FAR_METRES = 400;

const percentile = (values: readonly number[], share: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)]!);
};

const shareOf = (values: readonly number[], test: (value: number) => boolean) =>
  Math.round((values.filter(test).length / values.length) * 1000) / 1000;

/** How far off each method was. A positive error means it drew the bus ahead of where it really was. */
export function summarize(cases: readonly Case[]) {
  if (cases.length === 0) return { cases: 0 };
  const of = (method: Method) => {
    const signed = cases.map((one) => one.shown[method] - one.truth);
    const off = signed.map(Math.abs);
    const wrongSide = cases.filter(({ truth, shown, stops }) =>
      stops.some((stop) => stop > Math.min(truth, shown[method]) && stop < Math.max(truth, shown[method])),
    ).length;
    return {
      medianOffMetres: percentile(off, 0.5),
      p90OffMetres: percentile(off, 0.9),
      medianSignedMetres: percentile(signed, 0.5),
      within150m: shareOf(off, (metres) => metres <= NEAR_METRES),
      over400m: shareOf(off, (metres) => metres > FAR_METRES),
      aheadOver150m: shareOf(signed, (metres) => metres > NEAR_METRES),
      behindOver150m: shareOf(signed, (metres) => metres < -NEAR_METRES),
      wrongSideOfAStop: Math.round((wrongSide / cases.length) * 1000) / 1000,
    };
  };
  return {
    cases: cases.length,
    medianAgeSeconds: percentile(cases.map((one) => one.age), 0.5),
    dot: of('dot'),
    predicted: of('predicted'),
    anchored: of('anchored'),
  };
}
