import { flatAround, type LatLon } from '../geo.ts';
import { MAX_OFF_SHAPE_METRES, shapeSegmentStarts } from '../reliability/validate.ts';
import type { Schedule, TripShape } from '../schedule/schedule.ts';
import { busServiceDate } from './bus-notice.ts';
import { ESTIMATE_METHODS, metresAt, scheduledCalls, timeline, type TimelinePoint, timelineShift } from './position-estimate.ts';
import type { LiveTrips } from './trip-updates.ts';
import type { LiveBus } from './vehicles.ts';

/** Where a vehicle is at `at`, in Unix seconds. `metres` are along its trip's shape. */
export type TrackPoint = [at: number, metres: number, lon: number, lat: number];
/** The estimated movement of a vehicle. It moves steadily from each point to the next. */
export type BusTrack = readonly TrackPoint[];

/** A track is not carried further than this past the report, or past now for a train on the timetable. */
export const TRACK_SECONDS = 180;
/** How far along the shape a bus may be from where it is expected. A shape can pass the same street twice. */
const SEARCH_METRES = 1000;

/** Metres along the shape of a bus at `location`, or null when it is off the shape or too far along it from `expectedMetres`. */
export function placeReport(points: readonly LatLon[], starts: readonly number[], location: LatLon, expectedMetres: number): number | null {
  const flat = flatAround(location);
  let best: { readonly metres: number; readonly distance: number } | null = null;
  for (let i = 0; i < points.length - 1; i++) {
    const { distance, share } = flat.toSegment(points[i]!, points[i + 1]!);
    const metres = starts[i]! + share * (starts[i + 1]! - starts[i]!);
    if (distance > MAX_OFF_SHAPE_METRES || Math.abs(metres - expectedMetres) > SEARCH_METRES) continue;
    if (best === null || distance < best.distance) best = { metres, distance };
  }
  return best && best.metres;
}

/** Null when the feed predicts no time for the trip, the timetable has no such bus trip, or `placeReport` finds no place for the bus. */
export function busTrack(schedule: Pick<Schedule, 'timezone' | 'tripEnds' | 'tripTimes' | 'tripShape'>, trips: LiveTrips, bus: LiveBus): BusTrack | null {
  const { id } = bus.trip;
  const date = busServiceDate(schedule, bus);
  const update = trips.byDate.get(date)?.get(id) ?? trips.byDate.get(0)?.get(id);
  if (update?.kind !== 'running') return null;
  const times = schedule.tripTimes(id);
  if (times?.mode !== 'bus') return null;
  const shape = schedule.tripShape(id);
  if (!shape) return null;
  const expected = timeline(scheduledCalls(times, date, schedule.timezone), update, update.feedAt ?? trips.at, shape.stopMetres);
  if (!expected) return null;

  const starts = shapeSegmentStarts(shape.points);
  const placed = placeReport(shape.points, starts, bus.location, metresAt(expected, bus.seenAt));
  if (placed === null) return null;

  const fix = { seenAt: bus.seenAt, metres: placed };
  const shift = timelineShift(ESTIMATE_METHODS[times.agency], expected, fix);
  const shifted = expected.map(({ metres, arrive, depart }) => ({ metres, arrive: arrive - shift, depart: depart - shift }));
  return trackAlong(shape.points, starts, shifted, fix.seenAt, fix.seenAt + TRACK_SECONDS, fix.metres);
}

/** The movement that `expected` gives from `start` to `end`, in Unix seconds, along the shape and never behind `leastMetres`. */
export function trackAlong(
  points: TripShape['points'],
  starts: readonly number[],
  expected: readonly TimelinePoint[],
  start: number,
  end: number,
  leastMetres = 0,
): BusTrack {
  const steps = [
    { at: start, metres: metresAt(expected, start) },
    ...expected.flatMap(({ metres, arrive, depart }) => [{ at: arrive, metres }, { at: depart, metres }]).filter(({ at }) => at >= start && at < end),
    { at: end, metres: metresAt(expected, end) },
  ];
  // Where the line bends: at each corner of the road, and where the estimate passes `leastMetres`.
  const bends = [...starts, leastMetres].sort((a, b) => a - b);
  const bent = steps.flatMap((step, i) => {
    const from = steps[i - 1];
    if (!from) return [step];
    const passed = bends.filter((metres) => metres > from.metres && metres < step.metres);
    return [...passed.map((metres) => ({ at: from.at + ((metres - from.metres) / (step.metres - from.metres)) * (step.at - from.at), metres })), step];
  });
  return bent
    .map(({ at, metres }) => ({ at: round(at, 1), metres: round(Math.max(leastMetres, metres), 1) }))
    .filter(({ at, metres }, i, all) => at !== all[i - 1]?.at || metres !== all[i - 1]?.metres)
    // A wait needs only its two ends.
    .filter(({ metres }, i, all) => metres !== all[i - 1]?.metres || metres !== all[i + 1]?.metres)
    .map(({ at, metres }) => {
      const { lat, lon } = pointAlong(points, starts, metres);
      return [at, metres, round(lon, 6), round(lat, 6)];
    });
}

function pointAlong(points: readonly LatLon[], starts: readonly number[], metres: number): LatLon {
  const next = starts.findIndex((start) => start > metres);
  if (next === -1) return points.at(-1)!;
  if (next === 0) return points[0]!;
  const [a, b] = [points[next - 1]!, points[next]!];
  const share = (metres - starts[next - 1]!) / (starts[next]! - starts[next - 1]!);
  return { lat: a.lat + share * (b.lat - a.lat), lon: a.lon + share * (b.lon - a.lon) };
}

const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;
