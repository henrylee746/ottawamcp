import * as z from 'zod/v4';
import { distanceMeters, type LatLon } from '../geo.ts';
import { extraDestination, extraDirections } from '../live/extra-destination.ts';
import { type BusNotice, busNotices, busServiceDate } from '../live/bus-notice.ts';
import { busTrack } from '../live/bus-track.ts';
import { tripRun } from '../live/feed-message.ts';
import { type OwnBus, ownBuses, ownExtras, ownTrips } from '../live/own-trip.ts';
import type { ExtraTrip, LiveTrips } from '../live/trip-updates.ts';
import { type LiveReading, MAX_AGE_SECONDS } from '../live/live-feed.ts';
import type { LiveBuses } from '../live/vehicles.ts';
import type { Schedule, StopSummary, TripEnd } from '../schedule/schedule.ts';
import { stoCreditFor } from '../sto-credit.ts';
import { routeInput } from './find-route.ts';
import { busNoticeOutput, liveCheck, liveCheckOutput } from './live-check.ts';
import { busNoticeText, type DeparturesLanguage, fill, TEXT_COPY } from './next-departures-copy.ts';
import { requireSchedule } from './require-schedule.ts';
import { isoTime } from './time.ts';

export const liveBusesInput = z.object({
  trip_ids: z
    .array(z.string())
    .min(1)
    .max(500)
    .optional()
    .describe('Only the buses running these trips. Use the trip_id of a departure from next_departures or a ride from commute_advice.'),
  route: routeInput.optional().describe('Only this route, e.g. "95". Covers both directions.'),
  limit: z.number().int().min(1).max(2000).default(20).describe('Maximum number of buses to return.'),
  language: z.enum(['en', 'fr']).default('en').describe('Language of the reply text. Use "fr" when the user writes in French.'),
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

const directionEnd = z.object({ name: z.string(), stop_code: z.string().nullable() });

/**
 * Sent as the tool result's `_meta`, for a map. A model does not need it.
 * Tracks are for moving a bus between its reports. They are keyed by `trip_id`, then `bus_number`. A bus with nothing to
 * estimate its position from has none.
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
  'ottawamcp/bus_directions': z
    .record(z.string(), z.array(z.object({ headsign: z.string(), from: directionEnd, to: directionEnd })))
    .describe(
      'By `trip_id`, the directions of its route that a bus could be on, named as `route_schedule` names them, from any service day. ' +
        'Empty unless `route` is given. An extra trip can have more than one, and a bus that matches none is left out.',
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

type FoundBus = OwnBus & { readonly run: string; readonly notice: BusNotice | null };

/** The buses that match, and the first `limit` of them. */
function findBuses(schedule: Schedule, reading: LiveReading<LiveBuses>, input: z.output<typeof liveBusesInput>): { total: number; listed: FoundBus[] } {
  const live = ownBuses(schedule, reading);
  if (live.status === 'unavailable') return { total: 0, listed: [] };
  const wanted = input.trip_ids && new Set(input.trip_ids);
  const notices = busNotices(schedule, live);
  const found = live.feed.buses
    .filter((bus) => (bus.feedAt ?? live.feed.at) - bus.seenAt <= MAX_AGE_SECONDS)
    .map((bus) => ({ ...bus, run: tripRun(busServiceDate(schedule, bus), bus.trip.id) }))
    .filter(({ run, trip }) => (!wanted || wanted.has(run)) && (input.route === undefined || trip.route === input.route));
  return { total: found.length, listed: found.slice(0, input.limit).map((bus) => ({ ...bus, notice: notices.forBus(bus) })) };
}

/** The `_meta` for the buses that `liveBuses` lists. A bus with a notice gets no track, as it is not moving as predicted. */
export function liveBusMeta(
  deps: { schedule: Schedule | null; live: LiveReading<LiveBuses>; trips: LiveReading<LiveTrips> },
  input: z.output<typeof liveBusesInput>,
): LiveBusesMeta {
  const schedule = requireSchedule(deps.schedule);
  const { live } = deps;
  const trips = ownTrips(schedule, deps.trips);
  const extras = trips.status === 'checked' ? trips.feed.extras : [];
  const end = ({ name, code }: TripEnd) => ({ name, stop_code: code });
  const tracks: LiveBusesMeta['ottawamcp/tracks'] = {};
  const directions: LiveBusesMeta['ottawamcp/bus_directions'] = {};
  if (input.trip_ids || input.route !== undefined) {
    for (const bus of findBuses(schedule, live, input).listed) {
      if (input.trip_ids && trips.status === 'checked' && !bus.notice) {
        const track = busTrack(schedule, trips.feed, bus);
        if (track) (tracks[bus.run] ??= {})[bus.number] = track;
      }
      if (input.route !== undefined) {
        const timetabled = schedule.tripDirection(bus.trip.id);
        const found = timetabled ? [timetabled] : extraDirections(schedule, extras, bus.trip.id);
        if (found.length > 0) directions[bus.run] = found.map(({ headsign, from, to }) => ({ headsign, from: end(from), to: end(to) }));
      }
    }
  }
  return { 'ottawamcp/tracks': tracks, 'ottawamcp/bus_directions': directions };
}

export function liveBuses(
  deps: { schedule: Schedule | null; live: LiveReading<LiveBuses>; extras?: readonly ExtraTrip[] },
  input: z.output<typeof liveBusesInput>,
): LiveBusesResult {
  const schedule = requireSchedule(deps.schedule);
  const { live } = deps;
  const extras = ownExtras(schedule, deps.extras ?? []);
  const check = liveCheck(live, schedule.timezone);
  const { total, listed } = findBuses(schedule, live, input);
  const sto = listed.some(({ trip }) => trip.id.startsWith('sto:'));
  return {
    live_check: check,
    total,
    sto_credit: sto ? stoCreditFor(input.language, schedule, live) : null,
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

const en = {
  unavailable: 'Bus positions are not available: {reason}',
  none: 'No matching bus is reporting its position. A trip that has not started often has no bus yet, and the O-Train is not covered.',
  bus: 'Route {route}{destination}, bus {bus}: {place} ({latitude}, {longitude}) at {time}{notice}',
  to: ' to {headsign}',
  extraTrip: ' (extra trip)',
  near: 'near {stop}',
  notNear: 'not near a stop',
  more: '{count} more not shown.',
};

/** The feed's `reason` is written in English only, so the French sentence leaves it in `live_check`. */
const fr: typeof en = {
  unavailable: 'La position des bus n’est pas disponible : le flux en temps réel n’a pas répondu ou n’est pas configuré.',
  none: 'Aucun bus correspondant ne signale sa position. Un voyage qui n’a pas commencé n’a souvent pas encore de bus, et l’O-Train n’est pas couvert.',
  bus: 'Ligne {route}{destination}, bus {bus} : {place} ({latitude}, {longitude}) à {time}{notice}',
  to: ' vers {headsign}',
  extraTrip: ' (départ supplémentaire)',
  near: 'près de {stop}',
  notNear: 'loin d’un arrêt',
  more: 'Autres bus non affichés : {count}.',
};

const COPY: Record<DeparturesLanguage, typeof en> = { en, fr };

export function liveBusesText(result: LiveBusesResult, language: DeparturesLanguage = 'en'): string {
  const copy = COPY[language];
  if (result.live_check.status === 'unavailable') return fill(copy.unavailable, { reason: result.live_check.reason });
  if (result.total === 0) return copy.none;
  const lines = result.buses.map((bus) =>
    fill(copy.bus, {
      route: bus.route,
      destination: bus.headsign ? fill(copy.to, { headsign: bus.headsign }) : copy.extraTrip,
      bus: bus.bus_number,
      place: bus.near_stop ? fill(copy.near, { stop: bus.near_stop }) : copy.notNear,
      latitude: bus.latitude,
      longitude: bus.longitude,
      time: bus.seen_at.slice(11, 19),
      notice: bus.bus_notice ? `, ${busNoticeText(bus.bus_notice, TEXT_COPY[language])}` : '',
    }),
  );
  const more = result.total > result.buses.length ? [fill(copy.more, { count: result.total - result.buses.length })] : [];
  return [...lines, ...more, ...(result.sto_credit ? [result.sto_credit] : [])].join('\n');
}
