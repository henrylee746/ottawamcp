import { shapeSegmentStarts } from '../reliability/validate.ts';
import type { Schedule } from '../schedule/schedule.ts';
import { serviceDayOrigin, toGtfsDate } from '../schedule/service-day.ts';
import { type BusTrack, TRACK_SECONDS, trackAlong } from './bus-track.ts';
import { tripRun } from './feed-message.ts';
import { scheduledCalls } from './position-estimate.ts';

/** An O-Train trip where the timetable puts it. Nothing reports where the train really is. */
export type ScheduledTrain = { readonly id: string; readonly line: string; readonly track: BusTrack };

/** How far before now a track starts, so that a visitor whose clock is a little slow still sees the train. */
const LEAD_SECONDS = 60;

/**
 * The O-Train trips that the timetable has running between `now` and `TRACK_SECONDS` later.
 * A track never starts before its trip's first departure or ends after its last arrival.
 */
export function scheduledTrains(
  schedule: Pick<Schedule, 'timezone' | 'routes' | 'routeTrips' | 'tripEnds' | 'tripTimes' | 'tripShape'>,
  now: Temporal.Instant,
): ScheduledTrain[] {
  const at = now.epochMilliseconds / 1000;
  const today = now.toZonedDateTimeISO(schedule.timezone).toPlainDate();
  const lines = new Set(schedule.routes.filter(({ agency, mode }) => agency === 'oc-transpo' && mode === 'o-train').map(({ route }) => route));

  function train(line: string, serviceDate: Temporal.PlainDate, gtfsId: string): ScheduledTrain[] {
    const ends = schedule.tripEnds(gtfsId);
    if (ends?.mode !== 'o-train') return [];
    const origin = serviceDayOrigin(serviceDate, schedule.timezone).epochMilliseconds / 1000;
    const [start, end] = [origin + ends.start, origin + ends.end];
    if (start >= at + TRACK_SECONDS || end <= at) return [];
    const times = schedule.tripTimes(gtfsId);
    const shape = schedule.tripShape(gtfsId);
    if (!times || !shape) return [];
    const date = toGtfsDate(serviceDate);
    const { sequence, arrive, depart } = scheduledCalls(times, date, schedule.timezone);
    const expected = Array.from(sequence).flatMap((stop, i) => {
      const metres = shape.stopMetres.get(stop);
      return metres === undefined ? [] : [{ metres, arrive: arrive[i]!, depart: depart[i]! }];
    });
    const track = trackAlong(shape.points, shapeSegmentStarts(shape.points), expected, Math.max(start, at - LEAD_SECONDS), Math.min(end, at + TRACK_SECONDS));
    return [{ id: tripRun(date, gtfsId), line, track }];
  }

  // A service day runs past midnight, so yesterday's last trains can still be out.
  return [today.subtract({ days: 1 }), today].flatMap((serviceDate) =>
    [...lines].flatMap((line) => schedule.routeTrips({ route: line, agency: 'oc-transpo', serviceDate }).flatMap(({ gtfsId }) => train(line, serviceDate, gtfsId))),
  );
}
