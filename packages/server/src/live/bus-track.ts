import type { LatLon } from '../geo.ts';
import { MAX_OFF_SHAPE_METRES, projectOntoShape, shapeSegmentStarts } from '../reliability/validate.ts';
import type { Schedule } from '../schedule/schedule.ts';
import { busServiceDate } from './bus-notice.ts';
import { ESTIMATE_METHODS, metresAt, scheduledCalls, timeline, timelineShift } from './position-estimate.ts';
import type { LiveTrips } from './trip-updates.ts';
import type { LiveBus } from './vehicles.ts';

/** Where a bus is at `at`, in Unix seconds. `metres` are along its trip's shape. */
export type TrackPoint = [at: number, metres: number, lon: number, lat: number];
/** The estimated movement of a bus after a report. It moves steadily from each point to the next. */
export type BusTrack = readonly TrackPoint[];

/** An estimate is not carried further than this past the report. */
const TRACK_SECONDS = 180;
/** How far along the shape a bus may be from where it is expected. A shape can pass the same street twice. */
const SEARCH_METRES = 1000;

/** Null when the feed predicts no time for the trip, the timetable has no such bus trip, or the bus is off its route. */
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
  const near = metresAt(expected, bus.seenAt);
  const ahead = starts.findIndex((start) => start > near + SEARCH_METRES);
  const searched = ahead === -1 ? shape.points : shape.points.slice(0, ahead + 1);
  const place = projectOntoShape(bus.location, searched, starts, near - SEARCH_METRES);
  if (!place || place.distance > MAX_OFF_SHAPE_METRES) return null;

  const fix = { seenAt: bus.seenAt, metres: place.metres };
  const shift = timelineShift(ESTIMATE_METHODS[times.agency], expected, fix);
  const end = fix.seenAt + TRACK_SECONDS;
  const steps = [
    { at: fix.seenAt, metres: metresAt(expected, fix.seenAt + shift) },
    ...expected
      .flatMap(({ metres, arrive, depart }) => [{ at: arrive - shift, metres }, { at: depart - shift, metres }])
      .filter(({ at }) => at >= fix.seenAt && at < end),
    { at: end, metres: metresAt(expected, end + shift) },
  ];
  // Where the line bends: at each corner of the road, and where the estimate passes the report.
  const bends = [...starts, fix.metres].sort((a, b) => a - b);
  const bent = steps.flatMap((step, i) => {
    const from = steps[i - 1];
    if (!from) return [step];
    const passed = bends.filter((metres) => metres > from.metres && metres < step.metres);
    return [...passed.map((metres) => ({ at: from.at + ((metres - from.metres) / (step.metres - from.metres)) * (step.at - from.at), metres })), step];
  });
  return bent
    .map(({ at, metres }) => ({ at: round(at, 1), metres: round(Math.max(fix.metres, metres), 1) }))
    .filter(({ at, metres }, i, all) => at !== all[i - 1]?.at || metres !== all[i - 1]?.metres)
    // A wait needs only its two ends.
    .filter(({ metres }, i, all) => metres !== all[i - 1]?.metres || metres !== all[i + 1]?.metres)
    .map(({ at, metres }) => {
      const { lat, lon } = pointAlong(shape.points, starts, metres);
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
