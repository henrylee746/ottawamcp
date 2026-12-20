import type { Schedule } from '../schedule/schedule.ts';
import type { ExtraTrip } from './trip-updates.ts';

/** The timetable name of an extra trip's last stop, or null when that stop is not in the timetable. */
export function extraDestination(schedule: Schedule, extras: readonly ExtraTrip[], tripId: string): string | null {
  const found = extras.find((extra) => extra.trip.id === tripId);
  const stop = found?.calls.at(-1)?.stop;
  return stop === undefined ? null : schedule.stopName(stop, tripId.startsWith('sto:') ? 'sto' : 'oc-transpo');
}
