import type { Schedule, TripEnds } from '../schedule/schedule.ts';
import type { TripDescriptor } from './feed-message.ts';
import type { LiveReading } from './live-feed.ts';
import type { ExtraTrip, LiveTrips } from './trip-updates.ts';
import type { LiveBuses } from './vehicles.ts';

type TripRoutes = Pick<Schedule, 'tripEnds'>;

/**
 * OC Transpo can publish a timetable that gives a trip id to another trip while its live feed still uses the old ids.
 * STO's routes are not compared, as nobody has checked that its feed writes them as its timetable does.
 */
export function isSameTrip(timetabled: Pick<TripEnds, 'agency' | 'route'>, liveRoute: string | undefined): boolean {
  return !liveRoute || timetabled.agency === 'sto' || timetabled.route === liveRoute;
}

function idApartFromTimetable(schedule: TripRoutes, id: string, route: string | undefined): string {
  const timetabled = schedule.tripEnds(id);
  return timetabled && !isSameTrip(timetabled, route) ? `${id}@${route}` : id;
}

const withOwnId = <T extends { readonly trip: TripDescriptor }>(schedule: TripRoutes, live: T): T => ({
  ...live,
  trip: { ...live.trip, id: idApartFromTimetable(schedule, live.trip.id, live.trip.route) },
});

export function ownBuses(schedule: TripRoutes, live: LiveReading<LiveBuses>): LiveReading<LiveBuses> {
  if (live.status !== 'checked') return live;
  return { status: 'checked', feed: { ...live.feed, buses: live.feed.buses.map((bus) => withOwnId(schedule, bus)) } };
}

export const ownExtras = (schedule: TripRoutes, extras: readonly ExtraTrip[]): ExtraTrip[] => extras.map((extra) => withOwnId(schedule, extra));

const ownTripsByFeed = new WeakMap<LiveTrips, { readonly schedule: TripRoutes; readonly feed: LiveTrips }>();

export function ownTrips(schedule: TripRoutes, live: LiveReading): LiveReading {
  if (live.status !== 'checked') return live;
  let own = ownTripsByFeed.get(live.feed);
  if (own?.schedule !== schedule) {
    const byDate = new Map(
      [...live.feed.byDate].map(([date, trips]) => [date, new Map([...trips].map(([id, trip]) => [idApartFromTimetable(schedule, id, trip.route), trip]))]),
    );
    own = { schedule, feed: { ...live.feed, byDate, extras: ownExtras(schedule, live.feed.extras) } };
    ownTripsByFeed.set(live.feed, own);
  }
  return { status: 'checked', feed: own.feed };
}
