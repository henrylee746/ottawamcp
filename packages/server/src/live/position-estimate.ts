/**
 * Guesses where a bus is between its position reports (issue #221).
 * Distances are metres along the trip's shape and times are Unix seconds.
 */
import type { Agency } from '../schedule/agency.ts';
import type { TripTimes } from '../schedule/schedule.ts';
import { serviceDayOrigin } from '../schedule/service-day.ts';
import { plainDate } from './bus-notice.ts';
import { type Calls, matchByStop, predict } from './predict.ts';
import type { LiveTrip } from './trip-updates.ts';

/** When a trip is expected at one stop, and how far along its shape that stop is. */
export type TimelinePoint = { readonly metres: number; readonly arrive: number; readonly depart: number };

/** A position report, already placed on the shape. */
export type Fix = { readonly seenAt: number; readonly metres: number };

/** The timetable's times for one run of a trip, in Unix seconds. `date` is the service date as `toGtfsDate` writes it. */
export function scheduledCalls(times: TripTimes, date: number, timezone: string): Calls {
  const origin = serviceDayOrigin(plainDate(date), timezone).epochMilliseconds / 1000;
  const calls = [...times.calls];
  return {
    sequence: calls.map(([sequence]) => sequence),
    stopId: calls.map(([, call]) => call.stopId ?? ''),
    arrive: calls.map(([, call]) => origin + call.arrive),
    depart: calls.map(([, call]) => origin + call.depart),
  };
}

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

/**
 * - `predicted` puts the bus where the predicted stop times say.
 * - `anchored` starts from the report and moves at the speed the predicted stop times give for that stretch. A bus
 *   still at its first stop waits for its predicted departure.
 */
export type EstimateMethod = 'predicted' | 'anchored';

/** The method that `scripts/measure-position-estimate.ts` found closer to the truth for each agency. */
export const ESTIMATE_METHODS: Readonly<Record<Agency, EstimateMethod>> = { 'oc-transpo': 'predicted', sto: 'anchored' };

/** Seconds to add to a time before looking it up in the timeline. */
export function timelineShift(method: EstimateMethod, points: readonly TimelinePoint[], fix: Fix): number {
  if (method === 'predicted' || fix.metres <= points[0]!.metres) return 0;
  return timeAt(points, fix.metres) - fix.seenAt;
}

/** Where to draw the bus at `time`, given its latest report. Never behind that report. */
export function estimate(method: EstimateMethod, points: readonly TimelinePoint[], fix: Fix, time: number): number {
  return Math.max(fix.metres, metresAt(points, time + timelineShift(method, points, fix)));
}
