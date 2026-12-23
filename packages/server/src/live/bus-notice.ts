import { distanceMeters, type LatLon } from '../geo.ts';
import type { Agency } from '../schedule/agency.ts';
import type { Schedule } from '../schedule/schedule.ts';
import { fromGtfsDate, serviceDayOrigin, toGtfsDate } from '../schedule/service-day.ts';
import { tripRun } from './feed-message.ts';
import { type LiveReading, MAX_AGE_SECONDS } from './live-feed.ts';
import type { LiveBus, LiveBuses } from './vehicles.ts';

/** What a rider should know about the bus of a trip that its predicted time does not say. */
export type BusNotice =
  | { readonly state: 'waiting_to_start' }
  | { readonly state: 'no_bus_yet' }
  | { readonly state: 'stuck'; readonly stopped_minutes: number };

const AT_END_METRES = 250;
const NO_BUS_FROM_SECONDS = 2 * 60;
const NO_BUS_UNTIL_SECONDS = 30 * 60;
const STUCK_SECONDS = 5 * 60;
const STUCK_MAX_POSITION_AGE_SECONDS = 180;
const STUCK_PAST_END_SECONDS = 15 * 60;

type Run = { readonly start: number; readonly end: number; readonly first: LatLon; readonly last: LatLon };

export type BusNotices = {
  forRun(date: number, gtfsId: string): BusNotice | null;
  forBus(bus: LiveBus): BusNotice | null;
  /** No bus reports the run, and it is too soon after its start for no_bus_yet to say so. Callers check that the start has passed. */
  awaitingFirstReport(date: number, gtfsId: string): boolean;
};

type NoticeSchedule = Pick<Schedule, 'timezone' | 'tripEnds'>;

const NONE: BusNotices = { forRun: () => null, forBus: () => null, awaitingFirstReport: () => false };

export function busNotices(schedule: NoticeSchedule, live: LiveReading<LiveBuses>): BusNotices {
  if (live.status !== 'checked') return NONE;
  const { feed } = live;
  const atOf = (bus: LiveBus) => bus.feedAt ?? feed.at;
  const byRun = new Map<string, LiveBus>();
  const feedAtByAgency = new Map<Agency, number>();
  for (const bus of feed.buses) {
    feedAtByAgency.set(agencyOf(bus.trip.id), atOf(bus));
    if (atOf(bus) - bus.seenAt <= MAX_AGE_SECONDS) byRun.set(tripRun(busServiceDate(schedule, bus), bus.trip.id), bus);
  }
  const run = (date: number, gtfsId: string): (Run & { agency: Agency }) | null => {
    const ends = schedule.tripEnds(gtfsId);
    if (!ends || ends.mode !== 'bus') return null;
    const origin = serviceDayOrigin(fromGtfsDate(date), schedule.timezone).epochMilliseconds / 1000;
    return { agency: ends.agency, start: origin + ends.start, end: origin + ends.end, first: ends.first, last: ends.last };
  };
  return {
    forRun(date, gtfsId) {
      const trip = run(date, gtfsId);
      if (!trip) return null;
      const bus = byRun.get(tripRun(date, gtfsId));
      if (bus) return withBus(trip, bus, atOf(bus));
      const at = feedAtByAgency.get(trip.agency);
      if (at === undefined || at < trip.start + NO_BUS_FROM_SECONDS || at > trip.start + NO_BUS_UNTIL_SECONDS || at >= trip.end) return null;
      return { state: 'no_bus_yet' };
    },
    forBus(bus) {
      const trip = run(busServiceDate(schedule, bus), bus.trip.id);
      return trip && withBus(trip, bus, atOf(bus));
    },
    awaitingFirstReport(date, gtfsId) {
      const trip = run(date, gtfsId);
      if (!trip || byRun.has(tripRun(date, gtfsId))) return false;
      const at = feedAtByAgency.get(trip.agency);
      return at !== undefined && at < trip.start + NO_BUS_FROM_SECONDS;
    },
  };
}

function withBus(trip: Run, bus: LiveBus, at: number): BusNotice | null {
  const fromFirst = distanceMeters(bus.location, trip.first);
  if (fromFirst <= AT_END_METRES && bus.seenAt > trip.start && at <= (trip.start + trip.end) / 2) {
    return { state: 'waiting_to_start' };
  }
  const stopped = bus.seenAt - Math.max(bus.stillSince ?? bus.seenAt, trip.start);
  const notLongOver = bus.seenAt <= trip.end + STUCK_PAST_END_SECONDS;
  const awayFromEnds = fromFirst > AT_END_METRES && distanceMeters(bus.location, trip.last) > AT_END_METRES;
  if (stopped >= STUCK_SECONDS && at - bus.seenAt <= STUCK_MAX_POSITION_AGE_SECONDS && notLongOver && awayFromEnds) {
    return { state: 'stuck', stopped_minutes: Math.floor(stopped / 60) };
  }
  return null;
}

const agencyOf = (tripId: string): Agency => (tripId.startsWith('sto:') ? 'sto' : 'oc-transpo');

export function busServiceDate(schedule: NoticeSchedule, bus: LiveBus): number {
  if (bus.trip.date !== 0) return bus.trip.date;
  const calDate = Temporal.Instant.fromEpochMilliseconds(bus.seenAt * 1000).toZonedDateTimeISO(schedule.timezone).toPlainDate();
  const ends = schedule.tripEnds(bus.trip.id);
  if (!ends) return toGtfsDate(calDate);
  const midOffset = (ends.start + ends.end) / 2;
  let bestDate = calDate;
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const candidate of [calDate.subtract({ days: 1 }), calDate, calDate.add({ days: 1 })]) {
    const diff = Math.abs(bus.seenAt - (serviceDayOrigin(candidate, schedule.timezone).epochMilliseconds / 1000 + midOffset));
    if (diff < bestDiff) {
      bestDiff = diff;
      bestDate = candidate;
    }
  }
  return toGtfsDate(bestDate);
}
