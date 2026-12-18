import { distanceBetweenLines, type LatLon } from '../geo.ts';
import { type EventTiming, type RoadEvent, type TravelDirection, timingDuring } from './events.ts';

/** An event counts as on a path when its published line comes this close. */
const ON_PATH_METRES = 40;

export type EventOnPath = {
  readonly event: RoadEvent;
  readonly distance: number;
  readonly timing: Exclude<EventTiming, 'not_in_effect'>;
};

const OPPOSITE: Readonly<Record<TravelDirection, TravelDirection>> = {
  east: 'west',
  west: 'east',
  north: 'south',
  south: 'north',
};

/** Bearing of the segment of `path` nearest the event. Null when the path has no length. */
function pathDirection(points: readonly LatLon[], path: readonly LatLon[]): TravelDirection | null {
  let best: { a: LatLon; b: LatLon; distance: number } | null = null;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const distance = distanceBetweenLines(points, [a, b]);
    if (best === null || distance < best.distance) best = { a, b, distance };
  }
  if (best === null) return null;
  const east = (best.b.lon - best.a.lon) * Math.cos((((best.a.lat + best.b.lat) / 2) * Math.PI) / 180);
  const north = best.b.lat - best.a.lat;
  if (east === 0 && north === 0) return null;
  const deg = (((Math.atan2(east, north) * 180) / Math.PI) + 360) % 360;
  if (deg < 45 || deg >= 315) return 'north';
  if (deg < 135) return 'east';
  if (deg < 225) return 'south';
  return 'west';
}

/** Active events on `path` that may apply during [from, to], nearest first. A one-way closure is left off a bus going the opposite way. */
export function eventsAlongPath(
  events: readonly RoadEvent[],
  path: readonly LatLon[],
  from: Temporal.Instant,
  to: Temporal.Instant,
): EventOnPath[] {
  return events
    .flatMap((event): EventOnPath[] => {
      if (event.status !== 'ACTIVE') return [];
      const timing = timingDuring(event, from, to);
      if (timing === 'not_in_effect') return [];
      const distance = distanceBetweenLines(event.points, path);
      if (distance > ON_PATH_METRES) return [];
      const way = event.direction === null ? null : pathDirection(event.points, path);
      if (way !== null && event.direction !== null && way === OPPOSITE[event.direction]) return [];
      return [{ event, distance, timing }];
    })
    .sort((a, b) => a.distance - b.distance);
}
