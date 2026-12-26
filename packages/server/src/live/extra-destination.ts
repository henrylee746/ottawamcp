import type { Schedule, TripDirection } from '../schedule/schedule.ts';
import type { OwnExtraTrip } from './own-trip.ts';

/** The timetable name of an extra trip's last stop, or null when that stop is not in the timetable. */
export function extraDestination(schedule: Schedule, extras: readonly OwnExtraTrip[], tripId: string): string | null {
  const found = extras.find((extra) => extra.trip.id === tripId);
  const stop = found?.calls.at(-1)?.stop;
  return stop === undefined ? null : schedule.stopName(stop, tripId.startsWith('sto:') ? 'sto' : 'oc-transpo');
}

/**
 * The directions of its route that an extra trip could be on: those that call at its stops in order, and of them those
 * that also end where it does, when any do. The feed lists only the stops still ahead, so more than one can fit.
 * Empty when none does.
 */
export function extraDirections(schedule: Schedule, extras: readonly OwnExtraTrip[], tripId: string): TripDirection[] {
  const found = extras.find((extra) => extra.trip.id === tripId);
  const last = found?.calls.at(-1)?.stop;
  if (!found || last === undefined) return [];
  const along = schedule
    .routeDirections(tripId.startsWith('sto:') ? 'sto' : 'oc-transpo', found.trip.route)
    .filter(({ stops }) => {
      let next = 0;
      for (const stop of stops) if (stop === found.calls[next]?.stop) next += 1;
      return next === found.calls.length;
    });
  const ending = along.filter(({ stops }) => stops.at(-1) === last);
  const fitting = (ending.length > 0 ? ending : along).map(({ headsign, from, to }) => ({ headsign, from, to }));
  // Patterns that differ only in the road they take are one direction.
  return [...new Map(fitting.map((direction) => [JSON.stringify(direction), direction])).values()];
}
