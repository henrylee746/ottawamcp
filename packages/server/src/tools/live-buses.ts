import * as z from 'zod/v4';
import { distanceMeters, type LatLon } from '../geo.ts';
import { extraDestination } from '../live/extra-destination.ts';
import { type BusNotice, busNotices, busServiceDate } from '../live/bus-notice.ts';
import { type BusTrack, busTrack } from '../live/bus-track.ts';
import { tripRun } from '../live/feed-message.ts';
import type { ExtraTrip, LiveTrips } from '../live/trip-updates.ts';
import { type LiveReading, MAX_AGE_SECONDS } from '../live/live-feed.ts';
import type { LiveBus, LiveBuses } from '../live/vehicles.ts';
import type { Schedule, StopSummary } from '../schedule/schedule.ts';
import { stoCredit, stoUpdated } from '../sto-credit.ts';
import { busNoticeOutput, liveCheck, liveCheckOutput } from './live-check.ts';
import { busNoticeText } from './next-departures-copy.ts';
import { requireSchedule } from './require-schedule.ts';
import { isoTime } from './time.ts';

export const liveBusesInput = z.object({
  trip_ids: z
    .array(z.string())
    .min(1)
    .max(500)
    .optional()
    .describe('Only the buses running these trips. Use the trip_id of a departure from next_departures or a ride from commute_advice.'),
  route: z.string().trim().min(1).optional().describe('Only this route, e.g. "95". Covers both directions.'),
  limit: z.number().int().min(1).max(2000).default(20).describe('Maximum number of buses to return.'),
});

export const liveBusesOutput = z.object({
  live_check: liveCheckOutput,
  total: z.number().int().describe('Buses that match, before limit.'),
  buses: z.array(
    z.object({
      trip_id: z.string(),
      bus_number: z.string().describe('The number painted on the bus.'),
      route: z.string(),
      headsign: z.string().nullable().describe('The destination. For an extra trip, the name of its last stop, or null when that stop is not in the timetable.'),
      latitude: z.number(),
      longitude: z.number(),
      bearing: z.number().int().nullable().describe('Direction of travel in degrees clockwise from north.'),
      near_stop: z.string().nullable().describe('The closest stop to the bus, on its route or not. null when none is within 500 m.'),
      seen_at: z.string().describe('When the bus was there.'),
      bus_notice: busNoticeOutput,
    }),
  ),
  sto_credit: z.string().nullable().describe('STO\'s required attribution when a returned bus is theirs. Null otherwise.'),
});

export type LiveBusesResult = z.infer<typeof liveBusesOutput>;

/**
 * Sent as the tool result's `_meta`, for a map that moves a bus between its reports. A model does not need it.
 * Tracks are by `trip_id`, then `bus_number`. A bus with nothing to estimate its position from has none.
 */
export const liveBusesMeta = z.object({
  'ottawamcp/tracks': z.record(
    z.string(),
    z.record(
      z.string(),
      z
        .array(z.tuple([z.number(), z.number(), z.number(), z.number()]))
        .readonly()
        .describe('Unix seconds, metres along the route, longitude and latitude. The bus moves steadily from one point to the next.'),
    ),
  ),
});

export type LiveBusesMeta = z.infer<typeof liveBusesMeta>;

export const liveBusesDescription =
  'Where OC Transpo and STO buses are right now, from their GPS. Use it for "where is my bus": get the trip_id of a departure from ' +
  'next_departures or of a ride from commute_advice, then ask for that trip. Or give a route for all of its buses. Positions are ' +
  'usually 1 to 2 minutes old, so say when the bus was seen. A trip that has not started often has no bus yet. The O-Train is not included. ' +
  'bus_notice says when a bus waits at its first stop to start or may be stuck: not moved for some minutes away from the ends of its trip. ' +
  'For when a bus will arrive, use next_departures.';

const NEAR_METRES = 500;

type FoundBus = LiveBus & { readonly run: string; readonly notice: BusNotice | null };

/** The buses that match, and the first `limit` of them. */
function findBuses(schedule: Schedule, live: LiveReading<LiveBuses>, input: z.output<typeof liveBusesInput>): { total: number; listed: FoundBus[] } {
  if (live.status === 'unavailable') return { total: 0, listed: [] };
  const wanted = input.trip_ids && new Set(input.trip_ids);
  const notices = busNotices(schedule, live);
  const found = live.feed.buses
    .filter((bus) => (bus.feedAt ?? live.feed.at) - bus.seenAt <= MAX_AGE_SECONDS)
    .map((bus) => ({ ...bus, run: tripRun(busServiceDate(schedule, bus), bus.trip.id) }))
    .filter(({ run, trip }) => (!wanted || wanted.has(run)) && (input.route === undefined || trip.route === input.route));
  return { total: found.length, listed: found.slice(0, input.limit).map((bus) => ({ ...bus, notice: notices.forBus(bus) })) };
}

/** Tracks for the buses that `liveBuses` lists, only when the caller follows trips by id. A bus with a notice is not moving as predicted. */
export function liveBusTracks(
  deps: { schedule: Schedule | null; live: LiveReading<LiveBuses>; trips: LiveReading<LiveTrips> },
  input: z.output<typeof liveBusesInput>,
): LiveBusesMeta {
  const schedule = requireSchedule(deps.schedule);
  const { live, trips } = deps;
  const tracks: Record<string, Record<string, BusTrack>> = {};
  if (input.trip_ids && trips.status === 'checked') {
    for (const bus of findBuses(schedule, live, input).listed) {
      const track = bus.notice ? null : busTrack(schedule, trips.feed, bus);
      if (track) (tracks[bus.run] ??= {})[bus.number] = track;
    }
  }
  return { 'ottawamcp/tracks': tracks };
}

export function liveBuses(
  deps: { schedule: Schedule | null; live: LiveReading<LiveBuses>; extras?: readonly ExtraTrip[] },
  input: z.output<typeof liveBusesInput>,
): LiveBusesResult {
  const schedule = requireSchedule(deps.schedule);
  const { live } = deps;
  const extras = deps.extras ?? [];
  const check = liveCheck(live, schedule.timezone);
  const { total, listed } = findBuses(schedule, live, input);
  const sto = listed.some(({ trip }) => trip.id.startsWith('sto:'));
  const liveAsOf = live.status === 'checked'
    ? Temporal.Instant.fromEpochMilliseconds(live.feed.at * 1000).toZonedDateTimeISO(schedule.timezone).toPlainDate().toString()
    : null;
  return {
    live_check: check,
    total,
    sto_credit: sto ? stoCredit('en', stoUpdated(liveAsOf, schedule.importedOn(), schedule.feedEnd.toString())) : null,
    buses: listed.map((bus) => ({
      trip_id: bus.run,
      bus_number: bus.number,
      route: bus.trip.route,
      headsign: schedule.headsign(bus.trip.id) ?? extraDestination(schedule, extras, bus.trip.id),
      latitude: degrees(bus.location.lat),
      longitude: degrees(bus.location.lon),
      bearing: bus.bearing === null ? null : Math.round(bus.bearing),
      near_stop: closestStop(schedule.stops, bus.location),
      seen_at: isoTime(Temporal.Instant.fromEpochMilliseconds(bus.seenAt * 1000), schedule.timezone),
      bus_notice: bus.notice,
    })),
  };
}

/** Five decimals are about a metre, which is all that 32-bit positions hold. */
const degrees = (value: number) => Math.round(value * 1e5) / 1e5;

/** No stop further away than this in latitude can be within `NEAR_METRES`, which saves most of the distance sums. */
const NEAR_DEGREES = NEAR_METRES / 111_000;

function closestStop(stops: readonly StopSummary[], location: LatLon): string | null {
  let name: string | null = null;
  let closest = NEAR_METRES;
  for (const stop of stops) {
    if (Math.abs(stop.location.lat - location.lat) > NEAR_DEGREES) continue;
    const distance = distanceMeters(stop.location, location);
    if (distance > closest) continue;
    closest = distance;
    name = stop.name;
  }
  return name;
}

export function liveBusesText(result: LiveBusesResult): string {
  if (result.live_check.status === 'unavailable') return `Bus positions are not available: ${result.live_check.reason}`;
  if (result.total === 0) return 'No matching bus is reporting its position. A trip that has not started often has no bus yet, and the O-Train is not covered.';
  const lines = result.buses.map((bus) => {
    const name = `Route ${bus.route}${bus.headsign ? ` to ${bus.headsign}` : ' (extra trip)'}, bus ${bus.bus_number}`;
    const place = bus.near_stop ? `near ${bus.near_stop}` : 'not near a stop';
    const notice = bus.bus_notice ? `, ${busNoticeText(bus.bus_notice)}` : '';
    return `${name}: ${place} (${bus.latitude}, ${bus.longitude}) at ${bus.seen_at.slice(11, 19)}${notice}`;
  });
  const more = result.total > result.buses.length ? [`${result.total - result.buses.length} more not shown.`] : [];
  return [...lines, ...more, ...(result.sto_credit ? [result.sto_credit] : [])].join('\n');
}
