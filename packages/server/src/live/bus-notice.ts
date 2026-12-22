import { distanceMeters, type LatLon } from '../geo.ts';
import type { Agency } from '../schedule/agency.ts';
import type { Schedule } from '../schedule/schedule.ts';
import { serviceDayOrigin, toGtfsDate } from '../schedule/service-day.ts';
import { tripRun } from './feed-message.ts';
import { type LiveReading, MAX_AGE_SECONDS } from './live-feed.ts';
import type { LiveBus, LiveBuses } from './vehicles.ts';

/**
 * What a rider should know about the bus of a trip that its predicted time does not say. The feed keeps a countdown frozen
 * while the bus waits to start, and keeps an old prediction for a bus held up in traffic.
 */
export type BusNotice =
  | { readonly state: 'waiting_to_start' }
  | { readonly state: 'no_bus_yet' }
  | { readonly state: 'stuck'; readonly stopped_minutes: number };

/** A bus this close to the first or last stop is at the end of a trip, where standing is normal. Buses waiting to start stand at a median 44 m, 95% within 181 m. */
const AT_END_METRES = 250;
/** 92% of trips have a bus reporting 2 to 5 minutes after they start, and all of them by 10 minutes. */
const NO_BUS_FROM_SECONDS = 2 * 60;
const NO_BUS_UNTIL_SECONDS = 30 * 60;
const STUCK_SECONDS = 5 * 60;
/** Buses report about every 60 seconds and 99% within 106. An older position may be from before the bus moved on. */
const STUCK_FRESH_SECONDS = 180;
/** A bus still on its trip this long after the timetable end is more often parked with an old trip id than late. */
const STUCK_PAST_END_SECONDS = 15 * 60;

type Run = { readonly start: number; readonly end: number; readonly first: LatLon; readonly last: LatLon };

export type BusNotices = {
  /** The notice of one run of a timetable trip, its service date as `toGtfsDate` writes it. Null when there is nothing to say. */
  forRun(date: number, gtfsId: string): BusNotice | null;
  /** The notice of a bus from the same reading. */
  forBus(bus: LiveBus): BusNotice | null;
};

type NoticeSchedule = Pick<Schedule, 'timezone' | 'tripEnds'>;

const NONE: BusNotices = { forRun: () => null, forBus: () => null };

/** Notices from one reading of bus positions. A trip the timetable does not have, or one that is not a bus, has none. */
export function busNotices(schedule: NoticeSchedule, live: LiveReading<LiveBuses>): BusNotices {
  if (live.status !== 'checked') return NONE;
  const { feed } = live;
  const atOf = (bus: LiveBus) => bus.feedAt ?? feed.at;
  const byRun = new Map<string, LiveBus>();
  // When each agency's feed was made. A feed that did not answer is left out of the reading, so its trips have no bus.
  const agencyAt = new Map<Agency, number>();
  for (const bus of feed.buses) {
    agencyAt.set(agencyOf(bus.trip.id), atOf(bus));
    if (atOf(bus) - bus.seenAt <= MAX_AGE_SECONDS) byRun.set(tripRun(busServiceDate(schedule, bus), bus.trip.id), bus);
  }
  const run = (date: number, gtfsId: string): (Run & { agency: Agency }) | null => {
    const ends = schedule.tripEnds(gtfsId);
    if (!ends || ends.mode !== 'bus') return null;
    const origin = serviceDayOrigin(plainDate(date), schedule.timezone).epochMilliseconds / 1000;
    return { agency: ends.agency, start: origin + ends.start, end: origin + ends.end, first: ends.first, last: ends.last };
  };
  return {
    forRun(date, gtfsId) {
      const trip = run(date, gtfsId);
      if (!trip) return null;
      const bus = byRun.get(tripRun(date, gtfsId));
      if (bus) return withBus(trip, bus, atOf(bus));
      const at = agencyAt.get(trip.agency);
      if (at === undefined || at < trip.start + NO_BUS_FROM_SECONDS || at > trip.start + NO_BUS_UNTIL_SECONDS || at >= trip.end) return null;
      return { state: 'no_bus_yet' };
    },
    forBus(bus) {
      const trip = run(busServiceDate(schedule, bus), bus.trip.id);
      return trip && withBus(trip, bus, atOf(bus));
    },
  };
}

function withBus(trip: Run, bus: LiveBus, at: number): BusNotice | null {
  const fromFirst = distanceMeters(bus.location, trip.first);
  // The position must be from after the start, so a bus that was only early at the stop is not waiting.
  if (fromFirst <= AT_END_METRES && bus.seenAt > trip.start && at <= (trip.start + trip.end) / 2) {
    return { state: 'waiting_to_start' };
  }
  const stopped = bus.seenAt - (bus.stillSince ?? bus.seenAt);
  const midTrip = bus.seenAt > trip.start && bus.seenAt <= trip.end + STUCK_PAST_END_SECONDS;
  const awayFromEnds = fromFirst > AT_END_METRES && distanceMeters(bus.location, trip.last) > AT_END_METRES;
  if (stopped >= STUCK_SECONDS && at - bus.seenAt <= STUCK_FRESH_SECONDS && midTrip && awayFromEnds) {
    return { state: 'stuck', stopped_minutes: Math.floor(stopped / 60) };
  }
  return null;
}

const agencyOf = (tripId: string): Agency => (tripId.startsWith('sto:') ? 'sto' : 'oc-transpo');

/** Reads a date that `toGtfsDate` wrote. */
export const plainDate = (date: number) => Temporal.PlainDate.from({ year: Math.floor(date / 10_000), month: Math.floor(date / 100) % 100, day: date % 100 });

/**
 * The service date of the trip a bus runs, as `toGtfsDate` writes it. STO sends no date, so it is the day, of the three
 * around when the bus was seen, whose run of the trip is closest in time.
 */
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
