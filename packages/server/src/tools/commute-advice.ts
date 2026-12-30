import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import { estimateFare, FareEstimateSchema } from '../fares.ts';
import { distanceMeters, type LatLon } from '../geo.ts';
import { getOrSet } from '../get-or-set.ts';
import { type BusNotices, busNotices } from '../live/bus-notice.ts';
import { tripRun } from '../live/feed-message.ts';
import type { LiveFeed, LiveReading } from '../live/live-feed.ts';
import { ownBuses, ownTrips } from '../live/own-trip.ts';
import { alertsFor, type ServiceAlert, type ServiceAlertFeed } from '../live/service-alerts.ts';
import type { Leg } from '../planner/itinerary.ts';
import type { Network } from '../planner/network.ts';
import { type Exclusion, ExclusionSchema, excluding } from '../planner/exclusions.ts';
import { type Option, type Plan, planJourneys, type When } from '../planner/plan.ts';
import { RULES, walkLimits } from '../planner/rules.ts';
import { filterServiceDay } from '../planner/service-day.ts';
import type { Route, Walk } from '../planner/walking.ts';
import { type ParkAndCycleLot, type SeasonStatus, seasonStatus } from '../park-and-cycle.ts';
import { encodePolyline } from '../polyline.ts';
import { type Agency, AgencySchema } from '../schedule/agency.ts';
import { type Mode, ModeSchema } from '../schedule/mode.ts';
import { hourOf, resolveDayType, type DayType, type DelayQuery, type ReliabilityHistory } from '../reliability/history.ts';
import { fromGtfsDate, serviceDayOrigin } from '../schedule/service-day.ts';
import { MIN_DAYS, MIN_OBSERVATIONS, MIN_TRIPS, summariseDelays } from '../reliability/stats.ts';
import type { Schedule } from '../schedule/schedule.ts';
import type { Timetable } from '../schedule/timetable.ts';
import { WheelchairSchema } from '../schedule/wheelchair.ts';
import { stoCreditFor } from '../sto-credit.ts';
import { eventsAlongPath } from '../traffic/along-path.ts';
import { EventTypeSchema, PrioritySchema, type RoadEvent } from '../traffic/events.ts';
import type { Language, TrafficFeeds } from '../traffic/feeds.ts';
import type { ParkAndRide } from '../traffic/park-and-ride.ts';
import { alertCheckOutput, alertLine, busNoticeOutput, LIVE_NOTES, lateness, liveCheck, liveCheckOutput, serviceAlertOutput, serviceAlertResult } from './live-check.ts';
import { withBusNotice } from './next-departures-copy.ts';
import { type Origin, originOutput, originPoint, placeInput, resolveOrigin } from './place.ts';
import { requireSchedule } from './require-schedule.ts';
import { isoTime, parseTime, requireFeedDate } from './time.ts';

const TIME_FORMAT =
  'ISO 8601. With an offset ("2026-12-18T08:00-05:00") it is exact; without one ("2026-12-18T08:00") it is Ottawa local time.';

export const commuteAdviceInput = z.object({
  from: z.object(placeInput).describe('Where the trip starts: either stop_code, or latitude and longitude.'),
  to: z.object(placeInput).describe('Where the trip ends: either stop_code, or latitude and longitude.'),
  depart_at: z.string().optional().describe(`Leave at or after this time. ${TIME_FORMAT} Defaults to now. Not with arrive_by.`),
  arrive_by: z.string().optional().describe(`Arrive at or before this time. ${TIME_FORMAT} Not with depart_at.`),
  language: z.enum(['en', 'fr']).default('en').describe('Language of road event and OC Transpo alert text.'),
  limit: z.number().int().min(1).max(5).default(3).describe('Maximum number of transit options to return.'),
  walk_limit_m: z
    .number()
    .int()
    .min(100)
    .max(2000)
    .optional()
    .describe(
      `How far the rider will walk to the first stop and from the last one, in straight-line metres. Default ${RULES.accessRadius}. ` +
        `Walks between vehicles scale with it (${RULES.changeRadius} m at the default). Walking speed does not change.`,
    ),
  modes: z
    .array(z.enum(['o-train', 'bus']))
    .min(1)
    .max(2)
    .optional()
    .describe('Transit modes to use: "o-train" (O-Train rail lines), "bus" (OC Transpo and STO buses). Leave out for all modes.'),
  exclude: z
    .array(ExclusionSchema)
    .default([])
    .describe(
      'Kinds of service to leave out of every option, Park & Ride included. sto: STO buses in Gatineau. ' +
        'school: OC Transpo school routes, numbered 600 to 699. special_event: OC Transpo special event routes, numbered 400 to 499. ' +
        'A walk-only option is still given when walking is quicker. Use modes to keep only the O-Train or only buses.',
    ),
  park_and_ride: z
    .boolean()
    .default(false)
    .describe(
      'Also return one option that drives to a Park & Ride lot and takes transit from there. The drive is a straight-line ' +
        'distance, not a route, and its time is not counted: that option leaves from the lot.',
    ),
  drive_then_bike: z
    .boolean()
    .default(false)
    .describe(
      'Also return one option for driving part way and cycling the rest: it drives to a National Capital Commission (NCC) Park and Cycle lot on the way, ' +
        'then rides a bike from there to the destination, with no transit. The rider brings the bike. The drive is a straight-line distance, not routed or timed: ' +
        'that option leaves from the lot, at depart_at or in time for arrive_by. Lots the NCC closes in winter are left out on winter dates.',
    ),
  bike: z
    .boolean()
    .default(false)
    .describe(
      `Bike to the first stop and from the last stop (up to ${RULES.bikeAccessRadius} m straight line), with a bike-only option up to ${RULES.bikeOnlyRadius} m. ` +
        'Changes between vehicles stay walking. Uses bike-friendly streets from OpenStreetMap when built, else straight-line estimates.',
    ),
  brief: z
    .boolean()
    .default(false)
    .describe(
      'Return a shorter answer. Use it when you only need when to leave and which bus to take. ' +
        'Road events keep their headline but lose the message and lanes. Alerts keep their header but lose the description and link. ' +
        'Fields that say nothing are left out: unknown wheelchair access, a missing platform, empty lists, a null bus_notice, and the scheduled time of a ride that is not live. ' +
        'For the shortest answer, also set limit to 1. Leave it off to read the full text of road events and alerts.',
    ),
});

const stopOutput = z.object({
  stop_code: z.string().nullable().describe('null for the few stops without a 4-digit code.'),
  name: z.string(),
  platform: z.string().nullable(),
  wheelchair_boarding: WheelchairSchema.describe('Whether a wheelchair user can board here, as OC Transpo publishes it. unknown when it does not say.'),
});

const ownLegOutput = <K extends 'walk' | 'bike'>(kind: K, name: string) =>
  z.object({
    kind: z.literal(kind),
    from: stopOutput.nullable().describe(`null when the ${name} starts at the trip start.`),
    to: stopOutput.nullable().describe(`null when the ${name} ends at the destination.`),
    depart: z.string(),
    arrive: z.string(),
    metres: z.number().int(),
  });
const walkLegOutput = ownLegOutput('walk', 'walk');
const bikeLegOutput = ownLegOutput('bike', 'bike ride');

const roadEventOutput = z.object({
  id: z.number().int(),
  type: EventTypeSchema,
  priority: PrioritySchema,
  headline: z.string(),
  message: z.string(),
  lanes: z.string().nullable(),
  distance_m: z.number().int().describe('Distance from the event to the path of this bus.'),
  timing: z
    .enum(['in_effect', 'part_time', 'unknown'])
    .describe(
      'in_effect: scheduled while this bus is on this leg, including a daily clock the message states. part_time: within its dates, but the work happens only at certain hours the message does not pin down, or ' +
        'on and off, so it may not be under way; the message may say when. unknown: the City published no schedule for it.',
    ),
});

const rideLegOutput = z.object({
  kind: z.literal('ride'),
  agency: AgencySchema.describe('oc-transpo, or sto for a Société de transport de l’Outaouais bus in Gatineau. Both use some of the same route numbers.'),
  route: z.string(),
  mode: ModeSchema,
  headsign: z.string(),
  trip_id: z.string().describe('Identifies this trip on this date. For a bus, give it to live_buses to see where the bus is.'),
  from: stopOutput,
  to: stopOutput,
  status: z.enum(['predicted', 'scheduled']).describe('predicted: depart and arrive are OC Transpo’s live predictions. scheduled: they are timetable times.'),
  depart: z.string(),
  arrive: z.string(),
  scheduled_depart: z.string(),
  scheduled_arrive: z.string(),
  before_start_time: z
    .boolean()
    .describe('True when the trip is due to leave its first stop after now. A live time that matches the timetable then only repeats it, so the bus is not yet known to be on time.'),
  due_to_start: z
    .boolean()
    .describe(
      'True when this bus trip’s start time has just passed and no bus reports running it yet, before bus_notice says no_bus_yet. ' +
        'A live time that matches the timetable does not show that the trip has started.',
    ),
  wheelchair_accessible: WheelchairSchema.describe('Whether this vehicle takes a wheelchair, as OC Transpo publishes it. unknown when it does not say.'),
  road_events: z.array(roadEventOutput).describe('City road events on this part of the route. Only looked up for buses.'),
  service_alerts: z
    .array(serviceAlertOutput)
    .describe('OC Transpo notices (detours, stop moves, O-Train disruptions, replacement buses) that name this route or the stop where you get on or off.'),
  late_share: z.number().optional().describe('Share of recorded trips more than 5 minutes late at this boarding stop, hour and day type. Left out when there is not enough history.'),
  trips: z.number().int().optional().describe('Distinct trips behind late_share. Left out with late_share.'),
  bus_notice: busNoticeOutput,
});

const LabelSchema = z.enum(['earliest_arrival', 'latest_departure', 'fewest_transfers', 'no_road_events']);

const parkAndRideOutput = z.object({
  lot_id: z.number().int(),
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  straight_line_m: z.number().int().describe('From the trip start to the lot in a straight line. Driving is longer, and its time is not known.'),
  permits_required: z.boolean().nullable().describe('Whether the City says a permit is required. null when the feed does not say.'),
  free_parking_available: z
    .boolean()
    .nullable()
    .describe('Whether the City says free parking is available. null when the feed does not say. Hours are in notes, when the City publishes them.'),
  notes: z.string().nullable().describe('The City’s note for this lot, in the requested language.'),
});

const parkAndCycleOutput = z.object({
  lot_id: z.number().int(),
  name: z.string().describe('In the requested language.'),
  latitude: z.number(),
  longitude: z.number(),
  straight_line_m: z.number().int().describe('From the trip start to the lot in a straight line. Driving is longer, and its time is not known.'),
  season: z
    .enum(['year-round', 'summer-open', 'unknown'])
    .describe('On the trip date. summer-open: open then, but the NCC closes the lot from mid-November until spring. unknown: NCC data does not say when it is open.'),
  capacity: z.number().nullable().describe('Total spaces, not free spaces. null when NCC data does not say.'),
  paid: z.boolean().nullable().describe('Whether NCC data lists a parking fee. null when it does not say.'),
});

const optionOutput = z.object({
  park_and_ride: parkAndRideOutput
    .nullable()
    .describe('The lot this option drives to first, or null for the others. Its leave_at, duration and legs start at the lot.'),
  park_and_cycle: parkAndCycleOutput
    .optional()
    .describe(
      'Only on the drive_then_bike option: the NCC Park and Cycle lot to drive to first. Its leave_at, duration and legs are the bike ride from the lot, and leave out the drive.',
    ),
  fare: FareEstimateSchema.nullable().describe('Estimated adult single-ride fare in CAD for the transit legs, or null for a walk-only option.'),
  leave_at: z.string(),
  arrive_at: z.string(),
  duration_minutes: z.number().int(),
  transfers: z.number().int(),
  walk_metres: z.number().int(),
  bike_metres: z.number().int().optional().describe('Total cycling distance in metres. Left out when 0.'),
  labels: z
    .array(LabelSchema)
    .describe(
      'How this option compares with the others returned, leaving out the Park & Ride and drive_then_bike ones, whose drives are not timed. ' +
        'no_road_events: none were found on its bus legs.',
    ),
  legs: z.array(z.discriminatedUnion('kind', [walkLegOutput, bikeLegOutput, rideLegOutput])),
});

export const commuteAdviceOutput = z.object({
  from: originOutput.unwrap(),
  to: originOutput.unwrap(),
  request: z.object({
    kind: z.enum(['depart_at', 'arrive_by']),
    time: z.string(),
    walk_limit_m: z.number().int().describe('The straight-line walk to or from a stop that was searched.'),
    change_walk_limit_m: z.number().int().describe('The straight-line walk between vehicles that was searched.'),
    exclude: z.array(ExclusionSchema).describe('The kinds of service left out, as asked.'),
  }),
  live_check: liveCheckOutput,
  alert_check: alertCheckOutput,
  options: z.array(optionOutput),
  road_check: z.discriminatedUnion('status', [
    z.object({
      status: z.literal('checked'),
      events_not_placed: z.number().int().describe('Active or unreadable City events that have no usable location, so could not be matched.'),
    }),
    z.object({ status: z.literal('unavailable'), reason: z.string() }),
  ]),
  notes: z.array(z.string()),
});

/** What the tool replies with: the output above, or with brief set, the same with the fields the brief input names left out. */
const stopReply = stopOutput.partial({ platform: true, wheelchair_boarding: true });
const rideLegReply = rideLegOutput
  .extend({
    from: stopReply,
    to: stopReply,
    road_events: z.array(roadEventOutput.partial({ message: true, lanes: true })),
    service_alerts: z.array(serviceAlertOutput.partial({ description: true, url: true })),
  })
  .partial({ scheduled_depart: true, scheduled_arrive: true, wheelchair_accessible: true, road_events: true, service_alerts: true, before_start_time: true, due_to_start: true, late_share: true, trips: true, bus_notice: true });
const walkLegReply = walkLegOutput.extend({ from: stopReply.nullable(), to: stopReply.nullable() });
const bikeLegReply = bikeLegOutput.extend({ from: stopReply.nullable(), to: stopReply.nullable() });
export const commuteAdviceReply = commuteAdviceOutput.extend({
  options: z.array(
    optionOutput
      .extend({ legs: z.array(z.discriminatedUnion('kind', [walkLegReply, bikeLegReply, rideLegReply])) })
      .partial({ park_and_ride: true, fare: true }),
  ),
});

/**
 * Sent as the tool result's `_meta`: what a client needs to draw and phrase the answer, and a model does not.
 * `no_drive_then_bike` is there only when that option was asked for and there is none.
 * `paths[o][l]` is the encoded polyline of `options[o].legs[l]`, in the direction of travel. A walk follows the streets, or is a straight line where none are mapped.
 */
export const commuteAdviceMeta = z.object({
  'ottawamcp/paths': z.array(z.array(z.string())),
  'ottawamcp/search': z.object({
    no_transit: z.enum(['no_stop_near_origin', 'no_stop_near_destination', 'no_service']).nullable(),
    widened: z.boolean(),
    no_drive_then_bike: z.enum(['no_lot', 'lots_unavailable']).optional(),
  }),
});

export type CommuteAdviceMeta = z.infer<typeof commuteAdviceMeta>;
export type CommuteAdviceResult = z.infer<typeof commuteAdviceOutput>;
export type CommuteAdviceReply = z.infer<typeof commuteAdviceReply>;
type OptionResult = z.infer<typeof optionOutput>;
type LegResult = OptionResult['legs'][number];

export const commuteAdviceDescription =
  'Plan a trip on OC Transpo (bus and O-Train) and STO buses in Gatineau between two places in Ottawa or Gatineau, and list the City of Ottawa road events on ' +
  'the streets its buses use. Use it for "how do I get from A to B", "when should I leave" or "what could affect my ' +
  'commute". Give depart_at (default now) or arrive_by. Each place is a stop_code or a latitude and longitude: call ' +
  'find_stop first for a stop or station name, or find_place for a street address or landmark. Buses in the next few hours run at ' +
  'OC Transpo and STO live predicted times, and cancelled ones are left out, when live_check is "checked". The O-Train and later ' +
  'trips use the timetable. A feed that did not answer leaves that agency on the timetable. Stops and rides say whether they take a wheelchair when the feed publishes it. Set ' +
  'walk_limit_m for a shorter or longer walk, modes to keep only "o-train" or "bus", exclude to leave out STO, school routes or special event routes, bike to ride a bike to and from stops, park_and_ride for one option that drives to a lot and takes transit from there, and drive_then_bike for one that ' +
  'drives part way to an NCC Park and Cycle lot and cycles the rest. Neither drive is routed or timed. Each ride lists ' +
  'the OC Transpo alerts that name its route or stops, but trip times do not account for them. A road event on the route does not say whether or how long a bus will be held up. ' +
  'A ride’s bus_notice says when its bus has not left the first stop, no bus reports running it yet, or the bus may be stuck.';

type Place = { readonly origin: NonNullable<Origin>; readonly points: readonly LatLon[] };
type RoadFeed = { readonly check: CommuteAdviceResult['road_check']; readonly events: readonly RoadEvent[] };

export async function commuteAdvice(
  deps: { schedule: Schedule | null; live: LiveFeed; alerts: ServiceAlertFeed; traffic: TrafficFeeds; now: Temporal.Instant; reliability?: ReliabilityHistory | undefined },
  input: z.output<typeof commuteAdviceInput>,
): Promise<{ result: CommuteAdviceReply; meta: CommuteAdviceMeta }> {
  const schedule = requireSchedule(deps.schedule);
  const { timezone } = schedule;
  if (input.depart_at !== undefined && input.arrive_by !== undefined) {
    throw new ToolError('INVALID_INPUT', 'Give either depart_at or arrive_by, not both.');
  }
  const kind = input.arrive_by === undefined ? 'depart_at' : 'arrive_by';
  const asked = input.arrive_by ?? input.depart_at;
  const time = asked === undefined ? deps.now : parseTime(asked, timezone);
  const date = requireFeedDate(schedule, time);

  const from = resolvePlace(schedule, 'from', input.from);
  const to = resolvePlace(schedule, 'to', input.to);
  if (from.origin.latitude === to.origin.latitude && from.origin.longitude === to.origin.longitude) {
    throw new ToolError('INVALID_INPUT', 'from and to are the same place.');
  }

  const [live, buses, alertFeed, roads, lots, cycleLots] = await Promise.all([
    deps.live.trips().then((reading) => ownTrips(schedule, reading)),
    deps.live.buses().then((reading) => ownBuses(schedule, reading)),
    deps.alerts.alerts(input.language),
    readRoadEvents(deps.traffic, input.language),
    input.park_and_ride ? readLots(async () => (await deps.traffic.parkAndRides()).lots) : null,
    input.drive_then_bike ? readLots(() => deps.traffic.parkAndCycle()) : null,
  ]);
  const alerts = alertFeed.status === 'checked' ? alertFeed.feed.alerts : [];
  const trips = live.status === 'checked' ? live.feed : null;
  const timetable = schedule.timetable();
  const walkNetwork = timetable.network.walkingUpTo(walkLimits(input.walk_limit_m));
  const network = input.bike ? timetable.network.biking() : walkNetwork;
  // The search reaches a day away from `time`, and the service day before that can still run after midnight.
  const dayOffsets = kind === 'depart_at' ? [-1, 0, 1] : [-2, -1, 0];
  const requestedModes = input.modes ? new Set<Mode>(input.modes) : null;
  // Selecting both transit modes keeps all modes (including any future "other" mode).
  const filterModes = requestedModes && requestedModes.size < 2 ? requestedModes : null;
  const days = dayOffsets
    .map((offset) => timetable.serviceDay(date.add({ days: offset }), trips))
    .map((day) => (filterModes ? filterServiceDay(day, filterModes) : day))
    .map((day) => excluding(timetable.network, timetable.routes, day, input.exclude));
  const when: When = { kind, time: kind === 'depart_at' ? Math.ceil(unixSeconds(time)) : Math.floor(unixSeconds(time)) };
  const plan = planJourneys({ network, days, from: from.points, to: to.points, when, limit: input.limit });

  const iso = (seconds: number) => isoTime(instantOf(seconds), timezone);
  const context: LegContext = { now: unixSeconds(deps.now), timetable, events: roads.events, alerts, timezone, language: input.language, iso, reliability: deps.reliability, dayType: (d, agency) => resolveDayType(d, schedule, agency), cache: new Map(), notices: busNotices(schedule, buses) };
  const describe = (option: Option, start: Path, lot: ParkAndRide | null, net: Network = network) => {
    const paths = option.legs.map((leg) => legPath(leg, timetable, net, start, to.points));
    return { option: describeOption(option, paths, context, lot && lotOutput(lot, from.origin, input.language)), paths };
  };
  const planned = plan.options.map((option) => describe(option, from.points, null));
  if (plan.walkOnly) planned.push({ option: describeWalkOnly(plan.walkOnly.walk, when, iso, network.accessMode), paths: [plan.walkOnly.path()] });
  planned.sort(({ option: a }, { option: b }) =>
    kind === 'depart_at' ? compareTimes(a.arrive_at, b.arrive_at) : compareTimes(b.leave_at, a.leave_at),
  );
  const fromLot = (lot: ParkAndRide) => planJourneys({ network: walkNetwork, days, from: [lot.location], to: to.points, when, limit: 1 });
  const parked = lots?.status === 'read' ? parkAndRideOption(lots.lots, from.origin, to.origin, fromLot) : null;
  if (parked) planned.push(describe(parked.option, [parked.lot.location], parked.lot, walkNetwork));
  const rideFromLot = (lot: LatLon) => timetable.network.biking().directWalk([lot], to.points);
  const cycled = cycleLots?.status === 'read' ? driveThenBikeOption(cycleLots.lots, from.origin, to.origin, date, rideFromLot) : null;
  if (cycled) {
    const ride = describeWalkOnly(cycled.ride.walk, when, iso, 'bike');
    planned.push({ option: { ...ride, park_and_cycle: cycleLotOutput(cycled, from.origin, input.language) }, paths: [cycled.ride.path()] });
  }
  const options = withLabels(
    planned.map(({ option }) => option),
    roads.check.status === 'checked',
  );

  const result: CommuteAdviceResult = {
      from: from.origin,
      to: to.origin,
      request: {
        kind,
        time: isoTime(time, timezone),
        walk_limit_m: network.limits.access,
        change_walk_limit_m: network.limits.change,
        exclude: input.exclude,
      },
      live_check: liveCheck(live, timezone),
      alert_check: liveCheck(alertFeed, timezone),
      options,
      road_check: roads.check,
      notes: [
        ...exclusionNotes(input.exclude, options),
        ...notesFor(plan, network, when, live, alertFeed.status === 'checked', schedule, deps.now, filterModes),
        ...parkAndRideNotes(lots, parked, input.language, filterModes),
        ...driveThenBikeNotes(cycleLots, cycled, input.language),
        ...wheelchairNotes(options),
        ...stoNotes(options, input.language, schedule, live),
      ],
  };
  return {
    result: input.brief ? briefly(result) : result,
    meta: {
      'ottawamcp/paths': planned.map(({ paths }) => paths.map(encodePolyline)),
      'ottawamcp/search': {
        no_transit: plan.noTransit,
        widened: plan.widened,
        ...(cycleLots && !cycled && { no_drive_then_bike: cycleLots.status === 'read' ? 'no_lot' : 'lots_unavailable' }),
      },
    },
  };
}

type Path = readonly LatLon[];

/** The same answer without what a rider rarely needs: see `brief` in the input. It only drops fields, so every kept value is unchanged. */
function briefly(result: CommuteAdviceResult): CommuteAdviceReply {
  const stop = ({ platform, wheelchair_boarding, ...rest }: z.infer<typeof stopOutput>) => ({
    ...rest,
    ...(platform ? { platform } : {}),
    ...(wheelchair_boarding === 'unknown' ? {} : { wheelchair_boarding }),
  });
  const leg = (item: LegResult): CommuteAdviceReply['options'][number]['legs'][number] => {
    if (item.kind === 'walk' || item.kind === 'bike') return { ...item, from: item.from && stop(item.from), to: item.to && stop(item.to) };
    const { scheduled_depart, scheduled_arrive, wheelchair_accessible, road_events, service_alerts, late_share, trips, bus_notice, before_start_time, due_to_start, ...rest } = item;
    return {
      ...rest,
      from: stop(item.from),
      to: stop(item.to),
      ...(item.status === 'scheduled' ? {} : { scheduled_depart, scheduled_arrive }),
      ...(item.status === 'predicted' && before_start_time ? { before_start_time } : {}),
      ...(item.status === 'predicted' && due_to_start ? { due_to_start } : {}),
      ...(wheelchair_accessible === 'unknown' ? {} : { wheelchair_accessible }),
      ...(bus_notice === null ? {} : { bus_notice }),
      ...(road_events.length === 0 ? {} : { road_events: road_events.map(({ message, lanes, ...event }) => event) }),
      ...(service_alerts.length === 0 ? {} : { service_alerts: service_alerts.map(({ description, url, ...alert }) => alert) }),
    };
  };
  return {
    ...result,
    options: result.options.map(({ park_and_ride, fare, legs, ...option }) => ({
      ...(park_and_ride ? { park_and_ride } : {}),
      ...(fare === null ? {} : { fare }),
      ...option,
      legs: legs.map(leg),
    })),
  };
}

function legPath(leg: Leg, timetable: Timetable, network: Network, from: Path, to: Path): Path {
  if (leg.kind === 'ride') return timetable.path(leg.pattern.id, leg.fromPosition, leg.toPosition);
  return network.walkPath(leg.fromStop ?? from, leg.toStop ?? to);
}

type Lots<L> = { readonly status: 'read'; readonly lots: readonly L[] } | { readonly status: 'unavailable'; readonly reason: string };
type Parked = { readonly lot: ParkAndRide; readonly option: Option };
type Cycled = { readonly lot: ParkAndCycleLot; readonly season: Exclude<SeasonStatus, 'summer-closed'>; readonly ride: Route };

async function readLots<L>(read: () => Promise<readonly L[]>): Promise<Lots<L>> {
  try {
    return { status: 'read', lots: await read() };
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    return { status: 'unavailable', reason: error.message };
  }
}

/**
 * The nearest lot to the start, among those on the straight trip, that has a transit trip.
 * Nearest, because with no driving time, a lot further along would always look faster.
 */
function parkAndRideOption(lots: readonly ParkAndRide[], from: Place['origin'], to: Place['origin'], planFrom: (lot: ParkAndRide) => Plan): Parked | null {
  const start = originPoint(from);
  const end = originPoint(to);
  const onTheWay = lots
    .filter((lot) => onTheTrip(lot.location, start, end))
    .sort((a, b) => distanceMeters(start, a.location) - distanceMeters(start, b.location));
  for (const lot of onTheWay.slice(0, RULES.lotTries)) {
    const option = planFrom(lot).options[0];
    if (option) return { lot, option };
  }
  return null;
}

function driveThenBikeOption(
  lots: readonly ParkAndCycleLot[],
  from: Place['origin'],
  to: Place['origin'],
  date: Temporal.PlainDate,
  rideFrom: (lot: LatLon) => Route | null,
): Cycled | null {
  const start = originPoint(from);
  const end = originPoint(to);
  const candidates = lots
    .flatMap((lot) => {
      const season = seasonStatus(lot.season, date.toString());
      const location = { lat: lot.latitude, lon: lot.longitude };
      const rest = distanceMeters(location, end);
      const fits = rest >= RULES.parkAndCycleMinRide && rest <= RULES.parkAndCycleMaxRide && onTheTrip(location, start, end);
      return fits && season !== 'summer-closed' ? [{ lot, season, location }] : [];
    })
    .sort((a, b) => distanceMeters(start, a.location) - distanceMeters(start, b.location));
  for (const { lot, season, location } of candidates.slice(0, RULES.lotTries)) {
    const ride = rideFrom(location);
    if (ride && ride.walk.metres <= RULES.parkAndCycleMaxStreetRide) return { lot, season, ride };
  }
  return null;
}

/**
 * Ahead of the start, not past the destination, and no farther off the straight trip than it has moved along it.
 * A lot within a walk of the start counts when it is not behind the start. The bearing to it is not a detour.
 */
function onTheTrip(lot: LatLon, start: LatLon, end: LatLon): boolean {
  const trip = distanceMeters(start, end);
  if (trip === 0) return false;
  const toLot = distanceMeters(start, lot);
  const toEnd = distanceMeters(lot, end);
  const along = (toLot * toLot + trip * trip - toEnd * toEnd) / (2 * trip);
  if (along > trip || along < 0) return false;
  if (toLot <= RULES.accessRadius) return true;
  const cross = Math.sqrt(Math.max(0, toLot * toLot - along * along));
  return cross <= along;
}

function lotNote(lot: ParkAndRide, language: Language): string | null {
  return language === 'fr' ? (lot.notes.fr ?? lot.notes.en) : lot.notes.en;
}

function lotOutput(lot: ParkAndRide, from: Place['origin'], language: Language): z.infer<typeof parkAndRideOutput> {
  return {
    lot_id: lot.id,
    name: lot.name,
    latitude: lot.location.lat,
    longitude: lot.location.lon,
    straight_line_m: Math.round(distanceMeters(originPoint(from), lot.location)),
    permits_required: lot.permitsRequired,
    free_parking_available: lot.freeParkingAvailable,
    notes: lotNote(lot, language),
  };
}

function cycleLotOutput({ lot, season }: Cycled, from: Place['origin'], language: Language): z.infer<typeof parkAndCycleOutput> {
  const { latitude, longitude, capacity, paid } = lot;
  return {
    lot_id: lot.id,
    name: lot.name[language],
    latitude,
    longitude,
    straight_line_m: Math.round(distanceMeters(originPoint(from), { lat: latitude, lon: longitude })),
    season,
    capacity,
    paid,
  };
}

function driveThenBikeNotes(lots: Lots<ParkAndCycleLot> | null, cycled: Cycled | null, language: Language): string[] {
  if (lots === null) return [];
  if (lots.status === 'unavailable') return [`No drive-then-bike option: the NCC Park and Cycle lots could not be read. ${lots.reason}`];
  if (cycled === null) {
    return [
      `No drive-then-bike option. It needs an NCC Park and Cycle lot on the way and open on that date, ${RULES.parkAndCycleMinRide} to ${RULES.parkAndCycleMaxRide} m ` +
        `from the destination in a straight line, with at most ${RULES.parkAndCycleMaxStreetRide} m to ride. The ${RULES.lotTries} such lots nearest the start are tried.`,
    ];
  }
  const { lot, season, ride } = cycled;
  return [
    `The drive-then-bike option drives to ${lot.name[language]} first, then rides a bike the rest of the way. The distance to the lot is a straight line, not a route, ` +
      'and the drive is not timed: its leave_at is when to leave the lot, so set off earlier by however long the drive takes. ' +
      `The bike ride ${ride.walk.estimated ? 'is estimated from straight-line distance' : 'follows bike-friendly streets and paths from OpenStreetMap, at an average cycling speed'}. ` +
      'The lot may be full or closed: the NCC data has no live count of free spaces, so check the posted signs.',
    ...(season === 'summer-open' ? ['That lot is a summer lot. The NCC closes these from mid-November until spring.'] : []),
    ...(season === 'unknown' ? ['NCC data does not say when that lot is open.'] : []),
  ];
}

function parkAndRideNotes(lots: Lots<ParkAndRide> | null, parked: Parked | null, language: Language, filterModes: ReadonlySet<Mode> | null): string[] {
  if (lots === null) return [];
  if (lots.status === 'unavailable') return [`Park & Ride lots could not be read: ${lots.reason}`];
  if (parked === null) {
    const trip = filterModes?.has('o-train') ? 'an O-Train trip' : filterModes?.has('bus') ? 'a bus trip' : 'a transit trip';
    return [`No Park & Ride option: none of the ${RULES.lotTries} lots nearest the start, on the way to the destination, has ${trip} then.`];
  }
  const published = lotNote(parked.lot, language);
  return [
    `The Park & Ride option drives to ${parked.lot.name} first. Its distance is a straight line, not a route, and the drive is ` +
      'not timed: its leave_at is when to leave the lot, so set off earlier by however long the drive takes. The lot may be full; ' +
      'the City does not publish free spaces.',
    ...(published ? [published] : []),
  ];
}

function resolvePlace(schedule: Schedule, name: 'from' | 'to', input: z.output<typeof commuteAdviceInput>['from']): Place {
  const origin = resolveOrigin(schedule, input);
  if (!origin) throw new ToolError('INVALID_INPUT', `${name} needs a stop_code, or latitude and longitude.`);
  const points = input.stop_code === undefined ? [originPoint(origin)] : schedule.timetable().platformsOf(input.stop_code);
  return { origin, points };
}

async function readRoadEvents(traffic: TrafficFeeds, language: Language): Promise<RoadFeed> {
  try {
    const feed = await traffic.roadEvents(language);
    const unplaced = feed.events.filter((event) => event.status === 'ACTIVE' && event.points.length === 0).length;
    return { check: { status: 'checked', events_not_placed: feed.skipped + unplaced }, events: feed.events };
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    return { check: { status: 'unavailable', reason: error.message }, events: [] };
  }
}

function unixSeconds(instant: Temporal.Instant): number {
  return instant.epochMilliseconds / 1000;
}

function instantOf(seconds: number): Temporal.Instant {
  return Temporal.Instant.fromEpochMilliseconds(seconds * 1000);
}

function compareTimes(a: string, b: string): number {
  return Temporal.Instant.compare(a, b);
}

type Iso = (seconds: number) => string;
type LegContext = {
  /** Unix seconds. */
  readonly now: number;
  readonly timetable: Timetable;
  readonly events: readonly RoadEvent[];
  readonly alerts: readonly ServiceAlert[];
  readonly timezone: string;
  readonly language: Language;
  readonly iso: Iso;
  readonly reliability: ReliabilityHistory | undefined;
  readonly dayType: (date: number, agency?: Agency) => DayType;
  readonly cache: Map<string, { late_share: number; trips: number } | null>;
  readonly notices: BusNotices;
};

function describeOption(
  option: Option,
  paths: readonly Path[],
  context: LegContext,
  parkAndRide: OptionResult['park_and_ride'],
): OptionResult {
  const { iso, timezone, language } = context;
  const walked = option.legs.reduce((sum, leg) => (leg.kind === 'walk' && leg.mode !== 'bike' ? sum + leg.metres : sum), 0);
  const biked = option.legs.reduce((sum, leg) => (leg.kind === 'walk' && leg.mode === 'bike' ? sum + leg.metres : sum), 0);
  const legs = option.legs.map((leg, i) => describeLeg(leg, paths[i]!, context));
  const rides = legs.filter((leg) => leg.kind === 'ride').map((leg) => ({ agency: leg.agency, depart: leg.depart }));
  return {
    park_and_ride: parkAndRide,
    fare: estimateFare(rides, timezone, language),
    leave_at: iso(option.leave),
    arrive_at: iso(option.arrive),
    duration_minutes: Math.round((option.arrive - option.leave) / 60),
    transfers: option.rides - 1,
    walk_metres: Math.round(walked),
    ...(biked > 0 && { bike_metres: Math.round(biked) }),
    labels: [],
    legs,
  };
}

function describeLeg(leg: Leg, path: Path, { now, timetable, events, alerts, timezone, iso, reliability, dayType, cache, notices }: LegContext): LegResult {
  const stop = (id: number) => {
    const { code, name, platform, wheelchair } = timetable.platform(id);
    return { stop_code: code, name, platform, wheelchair_boarding: wheelchair };
  };
  if (leg.kind === 'walk') {
    return {
      kind: leg.mode === 'bike' ? 'bike' : 'walk',
      from: leg.fromStop === null ? null : stop(leg.fromStop),
      to: leg.toStop === null ? null : stop(leg.toStop),
      depart: iso(leg.depart),
      arrive: iso(leg.depart + leg.seconds),
      metres: Math.round(leg.metres),
    };
  }
  const { pattern, fromPosition, toPosition } = leg;
  const trip = timetable.trip(leg.trip.id);
  const from = stop(pattern.stops[fromPosition]!);
  const to = stop(pattern.stops[toPosition]!);
  const codes = [from.stop_code, to.stop_code].filter((code) => code !== null);
  const onPath =
    trip.mode === 'bus'
      ? eventsAlongPath(events, path, instantOf(leg.depart), instantOf(leg.arrive))
      : [];
  const fromPlatform = timetable.platform(pattern.stops[fromPosition]!);
  const stopKey = trip.agency === 'oc-transpo' ? fromPlatform.code : fromPlatform.gtfsId;
  const beforeStartTime = leg.trip.start + leg.trip.timing.depart[0]! > now;
  return {
    kind: 'ride',
    agency: trip.agency,
    route: trip.route,
    mode: trip.mode,
    headsign: timetable.headsignAt(pattern.id, fromPosition) ?? trip.headsign,
    trip_id: tripRun(leg.trip.date, trip.gtfs_id),
    from,
    to,
    status: leg.trip.live ? 'predicted' : 'scheduled',
    depart: iso(leg.depart),
    arrive: iso(leg.arrive),
    scheduled_depart: iso(leg.trip.start + leg.trip.timing.depart[fromPosition]!),
    scheduled_arrive: iso(leg.trip.start + leg.trip.timing.arrive[toPosition]!),
    before_start_time: beforeStartTime,
    due_to_start: !beforeStartTime && notices.awaitingFirstReport(leg.trip.date, trip.gtfs_id),
    wheelchair_accessible: trip.wheelchair,
    road_events: onPath.map(({ event, distance, timing }) => ({
      id: event.id,
      type: event.type,
      priority: event.priority,
      headline: event.headline,
      message: event.message,
      lanes: event.lanes,
      distance_m: Math.round(distance),
      timing,
    })),
    service_alerts:
      trip.agency === 'oc-transpo'
        ? alertsFor(alerts, [trip.route], codes, [from.name, to.name]).map((alert) => serviceAlertResult(alert, timezone))
        : [],
    ...(reliability && trip.mode === 'bus' && stopKey !== null
      ? lateShare(reliability, cache, {
          agency: trip.agency,
          route: trip.route,
          stop: stopKey,
          hour: hourOf(serviceSeconds(leg.trip.date, leg.trip.start + leg.trip.timing.depart[fromPosition]!, timezone)),
          dayType: dayType(leg.trip.date, trip.agency),
        })
      : null),
    bus_notice: notices.forRun(leg.trip.date, trip.gtfs_id),
  };
}

function lateShare(history: ReliabilityHistory, cache: LegContext['cache'], query: DelayQuery): { late_share: number; trips: number } | null {
  return getOrSet(cache, [query.agency, query.route, query.stop, query.hour, query.dayType].join('\0'), () => {
    const sample = history.delays(query);
    const summary = summariseDelays(sample.delays);
    return summary && summary.n >= MIN_OBSERVATIONS && sample.trips >= MIN_TRIPS && sample.days >= MIN_DAYS
      ? { late_share: Math.round(summary.late * 1000) / 1000, trips: sample.trips }
      : null;
  });
}

function serviceSeconds(date: number, unix: number, timezone: string): number {
  return unix - serviceDayOrigin(fromGtfsDate(date), timezone).epochMilliseconds / 1000;
}

function describeWalkOnly(walk: Walk, when: When, iso: Iso, mode: 'walk' | 'bike'): OptionResult {
  const leave = when.kind === 'depart_at' ? when.time : when.time - walk.seconds;
  const times = { leave_at: iso(leave), arrive_at: iso(leave + walk.seconds) };
  const metres = Math.round(walk.metres);
  return {
    park_and_ride: null,
    fare: null,
    ...times,
    duration_minutes: Math.round(walk.seconds / 60),
    transfers: 0,
    walk_metres: mode === 'bike' ? 0 : metres,
    ...(mode === 'bike' && { bike_metres: metres }),
    labels: [],
    legs: [{ kind: mode, from: null, to: null, depart: times.leave_at, arrive: times.arrive_at, metres }],
  };
}

function withLabels(options: readonly OptionResult[], roadsChecked: boolean): OptionResult[] {
  const isTimed = (option: OptionResult) => option.park_and_ride === null && !option.park_and_cycle;
  const comparable = options.filter(isTimed);
  const earliest = comparable.map((option) => option.arrive_at).sort(compareTimes)[0];
  const latest = comparable.map((option) => option.leave_at).sort(compareTimes).at(-1);
  const fewest = Math.min(...comparable.map((option) => option.transfers));
  return options.map((option) => {
    const rides = option.legs.filter((leg) => leg.kind === 'ride');
    const labels: OptionResult['labels'] = [];
    if (isTimed(option)) {
      if (option.arrive_at === earliest) labels.push('earliest_arrival');
      if (option.leave_at === latest) labels.push('latest_departure');
      if (option.transfers === fewest) labels.push('fewest_transfers');
    }
    if (roadsChecked && rides.length > 0 && rides.every((ride) => ride.road_events.length === 0)) labels.push('no_road_events');
    return { ...option, labels };
  });
}

const WINDOW_MINUTES = RULES.windowSeconds / 60;
const SEARCH_HOURS = RULES.maxSearchSeconds / 3600;

function notesFor(
  plan: Plan,
  network: Network,
  when: When,
  live: LiveReading,
  alertsChecked: boolean,
  schedule: Schedule,
  now: Temporal.Instant,
  filterModes: ReadonlySet<Mode> | null,
): string[] {
  const notes = [live.status === 'checked' ? `${LIVE_NOTES.checked} Cancelled trips are left out.` : LIVE_NOTES.unavailable];
  const side = when.kind === 'depart_at' ? 'after' : 'before';
  const tripLabel = filterModes?.has('o-train') ? 'O-Train trip' : filterModes?.has('bus') ? 'bus trip' : 'transit trip';
  const byMode = network.accessMode === 'bike' ? 'by bike' : 'on foot';
  const fasterThan = network.accessMode === 'bike' ? 'faster than biking ' : 'faster than walking ';
  switch (plan.noTransit) {
    case 'no_stop_near_origin':
    case 'no_stop_near_destination': {
      const end = plan.noTransit === 'no_stop_near_origin' ? 'start' : 'destination';
      notes.unshift(`No transit trip: no OC Transpo or STO stop with service within ${network.limits.access} m of the ${end} can be reached ${byMode}.`);
      break;
    }
    case 'no_service':
      notes.unshift(
        `No ${tripLabel}: nothing ${plan.walkOnly ? fasterThan : ''}is scheduled in the ` +
          `${plan.widened ? `${SEARCH_HOURS} hours` : `${WINDOW_MINUTES} minutes`} ${side} the requested time, ` +
          `with at most ${RULES.maxRides - 1} transfers. The loaded timetable covers ${schedule.feedStart} to ${schedule.feedEnd}.`,
      );
      break;
    case null:
      if (plan.widened) {
        notes.unshift(
          when.kind === 'depart_at'
            ? `No trip leaves in the ${WINDOW_MINUTES} minutes after the requested time. These are the next ones.`
            : `The latest trip that arrives in time leaves more than ${WINDOW_MINUTES} minutes before the requested time.`,
        );
      }
      notes.push(
        'Road events are City events near the route. A closure that names one direction is left off a bus going the opposite way. One that names no direction may still be the other way.',
      );
      if (alertsChecked) notes.push('OC Transpo alerts are shown on the rides they name. Trip times do not account for detours.');
      if (when.time - unixSeconds(now) > 24 * 3600) {
        notes.push('This trip is more than a day ahead. The City feed only shows the events published now.');
      }
  }
  const accessLegs = [
    ...plan.options.flatMap((option) => option.legs.filter((leg) => leg.kind === 'walk')),
    ...(plan.walkOnly ? [{ ...plan.walkOnly.walk, mode: network.accessMode }] : []),
  ];
  const walks = accessLegs.filter((leg) => leg.mode !== 'bike');
  const bikes = accessLegs.filter((leg) => leg.mode === 'bike');
  if (walks.some((walk) => walk.estimated)) notes.push('Walks inside a station, or where no streets are mapped, are estimated from straight-line distance.');
  if (walks.some((walk) => !walk.estimated)) notes.push('Walks follow streets and paths from OpenStreetMap, at an average walking speed.');
  if (bikes.some((bike) => bike.estimated)) notes.push('Bike distances where no bike streets are mapped are estimated from straight-line distance.');
  if (bikes.some((bike) => !bike.estimated)) notes.push('Bike rides follow bike-friendly streets and paths from OpenStreetMap, at an average cycling speed.');
  return notes;
}

function stoNotes(options: readonly OptionResult[], language: Language, schedule: Schedule, live: LiveReading): string[] {
  if (!options.some((option) => option.legs.some((leg) => leg.kind === 'ride' && leg.agency === 'sto'))) return [];
  return [stoCreditFor(language, schedule, live)];
}

function exclusionNotes(exclude: readonly Exclusion[], options: readonly OptionResult[]): string[] {
  if (exclude.length === 0 || options.some((option) => option.legs.some((leg) => leg.kind === 'ride'))) return [];
  return [`With ${new Intl.ListFormat('en').format(new Set(exclude))} excluded, no transit trip was found. Excluding less may find one.`];
}

function wheelchairNotes(options: readonly OptionResult[]): string[] {
  const stops = options.flatMap((option) => option.legs.flatMap((leg) => (leg.kind === 'ride' ? [leg.from, leg.to] : [])));
  return stops.some((stop) => stop.wheelchair_boarding === 'unknown')
    ? ['OC Transpo does not say whether some of these stops take a wheelchair; their wheelchair_boarding is unknown.']
    : [];
}

export function commuteAdviceText(result: CommuteAdviceReply): string {
  const placeName = (place: CommuteAdviceResult['from']) =>
    place.stop_code ? `${place.stop_name} (${place.stop_code})` : `${place.latitude}, ${place.longitude}`;
  const day = result.request.time.slice(0, 10);
  const clock = (time: string) => (time.startsWith(day) ? time.slice(11, 16) : `${time.slice(0, 10)} ${time.slice(11, 16)}`);
  const excluded = result.request.exclude.length > 0 ? `, excluding ${result.request.exclude.join(', ')}` : '';
  const asked = `${result.request.kind === 'depart_at' ? 'leaving from' : 'arriving by'} ${day} ${clock(result.request.time)}${excluded}`;
  const lines = [`${placeName(result.from)} to ${placeName(result.to)}, ${asked}:`];
  for (const [i, option] of result.options.entries()) {
    const rides = option.legs.filter((leg) => leg.kind === 'ride').length;
    const onlyKind = option.park_and_cycle ? 'bike from the lot' : option.legs.some((leg) => leg.kind === 'bike') ? 'bike only' : 'walk only';
    const changes = rides === 0 ? onlyKind : option.transfers === 0 ? 'direct' : `${option.transfers} transfer${option.transfers > 1 ? 's' : ''}`;
    const labels = option.labels.length > 0 ? ` [${option.labels.join(', ').replaceAll('_', ' ')}]` : '';
    const lot = option.park_and_ride ?? option.park_and_cycle;
    const drive = lot ? `${option.park_and_ride ? 'Park & Ride' : 'Drive then bike'}: drive ${(lot.straight_line_m / 1000).toFixed(1)} km in a straight line to ${lot.name} (not timed), then ` : '';
    const fare = option.fare ? `, $${option.fare.amount.toFixed(2)} CAD (cash $${option.fare.cash_amount.toFixed(2)})` : '';
    const move =
      option.bike_metres && option.bike_metres > 0
        ? `${option.bike_metres} m biking${option.walk_metres > 0 ? `, ${option.walk_metres} m walking` : ''}`
        : `${option.walk_metres} m walking`;
    lines.push(
      `${i + 1}. ${drive}${clock(option.leave_at)} to ${clock(option.arrive_at)}, ${option.duration_minutes} min, ${changes}, ` +
        `${move}${fare}${labels}`,
    );
    for (const leg of option.legs) lines.push(...legLines(leg, clock));
  }
  if (result.road_check.status === 'unavailable') lines.push(`Road events could not be checked: ${result.road_check.reason}`);
  if (result.alert_check.status === 'unavailable') lines.push(`OC Transpo alerts could not be checked: ${result.alert_check.reason}`);
  return [...lines, ...result.notes].join('\n');
}

function legLines(leg: CommuteAdviceReply['options'][number]['legs'][number], clock: (time: string) => string): string[] {
  const stopName = (stop: { name: string; platform?: string | null | undefined }) => (stop.platform ? `${stop.name} (platform ${stop.platform})` : stop.name);
  if (leg.kind === 'walk' || leg.kind === 'bike') {
    return [`   ${clock(leg.depart)} ${leg.kind} ${leg.metres} m to ${leg.to ? stopName(leg.to) : 'the destination'}`];
  }
  const route = leg.mode === 'o-train' ? `O-Train ${leg.route}` : leg.agency === 'sto' ? `STO Route ${leg.route}` : `Route ${leg.route}`;
  const wheelchair = Object.entries({ vehicle: leg.wheelchair_accessible, 'boarding stop': leg.from.wheelchair_boarding, 'exit stop': leg.to.wheelchair_boarding })
    .filter(([, access]) => access !== undefined && access !== 'unknown')
    .map(([what, access]) => `${what} ${access}`);
  const words = leg.before_start_time
    ? { onTime: 'not started yet', offPrefix: 'not started yet, expected' }
    : leg.due_to_start
      ? { onTime: 'due to start' }
      : {};
  return [
    `   ${clock(leg.depart)} ${route} to ${leg.headsign} from ${stopName(leg.from)}, off at ${stopName(leg.to)} ${clock(leg.arrive)} ` +
      `(${withBusNotice(lateness(leg.status, leg.scheduled_depart ?? leg.depart, leg.depart, words), leg.bus_notice)})${wheelchair.length > 0 ? `, wheelchair: ${wheelchair.join(', ')}` : ''}${leg.late_share === undefined ? '' : `, late ${Math.round(leg.late_share * 100)}% of ${leg.trips} trips`}`,
    ...(leg.road_events ?? []).map((event) => {
      const timing = {
        in_effect: 'scheduled during this ride',
        part_time: 'at certain hours only, may not be under way',
        unknown: 'no schedule published',
      }[event.timing];
      return `      ${event.type} ${event.priority}, ${event.distance_m} m from the route, ${timing}: ${event.headline}.${event.message === undefined ? '' : ` ${event.message}`}`;
    }),
    ...(leg.service_alerts ?? []).map((alert) => `      ${alert.description === undefined ? `OC Transpo alert: ${alert.header}` : alertLine({ ...alert, description: alert.description, url: alert.url ?? '' })}`),
  ];
}
