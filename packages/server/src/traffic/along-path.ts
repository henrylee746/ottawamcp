import { distanceToPath, type LatLon } from '../geo.ts';
import { type RoadEvent, scheduledDuring } from './events.ts';

/** An event counts as on a path when one of its points is this close. */
const ON_PATH_METRES = 40;

export type EventOnPath = {
  readonly event: RoadEvent;
  readonly distance: number;
  /** `unknown` when the City published no schedule for the event. */
  readonly timing: 'in_effect' | 'unknown';
};

/** Active events on `path` whose schedule overlaps [from, to], nearest first. */
export function eventsAlongPath(
  events: readonly RoadEvent[],
  path: readonly LatLon[],
  from: Temporal.Instant,
  to: Temporal.Instant,
): EventOnPath[] {
  return events
    .flatMap((event): EventOnPath[] => {
      if (event.status !== 'ACTIVE') return [];
      const scheduled = scheduledDuring(event.schedule, from, to);
      if (scheduled === false) return [];
      const distance = Math.min(...event.points.map((point) => distanceToPath(point, path)));
      return distance <= ON_PATH_METRES ? [{ event, distance, timing: scheduled === null ? 'unknown' : 'in_effect' }] : [];
    })
    .sort((a, b) => a.distance - b.distance);
}
