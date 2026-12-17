import { distanceToPath, type LatLon } from '../geo.ts';
import { type EventTiming, type RoadEvent, timingDuring } from './events.ts';

/** An event counts as on a path when one of its points is this close. */
const ON_PATH_METRES = 40;

export type EventOnPath = {
  readonly event: RoadEvent;
  readonly distance: number;
  readonly timing: Exclude<EventTiming, 'not_in_effect'>;
};

/** Active events on `path` that may apply during [from, to], nearest first. */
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
      const distance = Math.min(...event.points.map((point) => distanceToPath(point, path)));
      return distance <= ON_PATH_METRES ? [{ event, distance, timing }] : [];
    })
    .sort((a, b) => a.distance - b.distance);
}
