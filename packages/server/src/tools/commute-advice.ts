import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import type { LatLon } from '../geo.ts';
import { tripRun } from '../live/feed-message.ts';
import type { LiveFeed, LiveReading } from '../live/live-feed.ts';
import type { Leg } from '../planner/itinerary.ts';
import { type Option, type Plan, planJourneys, type When } from '../planner/plan.ts';
import { RULES } from '../planner/rules.ts';
import type { Walk } from '../planner/walking.ts';
import { encodePolyline } from '../polyline.ts';
import { ModeSchema } from '../schedule/mode.ts';
import type { Schedule } from '../schedule/schedule.ts';
import type { Timetable } from '../schedule/timetable.ts';
import { eventsAlongPath } from '../traffic/along-path.ts';
import { EventTypeSchema, PrioritySchema, type RoadEvent } from '../traffic/events.ts';
import type { Language, TrafficFeeds } from '../traffic/feeds.ts';
import { LIVE_NOTES, lateness, liveCheck, liveCheckOutput } from './live-check.ts';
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
  language: z.enum(['en', 'fr']).default('en').describe('Language of road event headlines and messages.'),
  limit: z.number().int().min(1).max(5).default(3).describe('Maximum number of transit options to return.'),
});

const stopOutput = z.object({
  stop_code: z.string().nullable().describe('null for the few stops without a 4-digit code.'),
  name: z.string(),
  platform: z.string().nullable(),
});

const walkLegOutput = z.object({
  kind: z.literal('walk'),
  from: stopOutput.nullable().describe('null when the walk starts at the trip start.'),
  to: stopOutput.nullable().describe('null when the walk ends at the destination.'),
  depart: z.string(),
  arrive: z.string(),
  metres: z.number().int(),
});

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
      'in_effect: scheduled while this bus is on this leg. part_time: within its dates, but the work happens only at certain hours or ' +
        'on and off, so it may not be under way; the message may say when. unknown: the City published no schedule for it.',
    ),
});

const rideLegOutput = z.object({
  kind: z.literal('ride'),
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
  road_events: z.array(roadEventOutput).describe('City road events on this part of the route. Only looked up for buses.'),
});

const LabelSchema = z.enum(['earliest_arrival', 'latest_departure', 'fewest_transfers', 'no_road_events']);

const optionOutput = z.object({
  leave_at: z.string(),
  arrive_at: z.string(),
  duration_minutes: z.number().int(),
  transfers: z.number().int(),
  walk_metres: z.number().int(),
  labels: z
    .array(LabelSchema)
    .describe('How this option compares with the others returned. no_road_events: none were found on its bus legs.'),
  legs: z.array(z.discriminatedUnion('kind', [walkLegOutput, rideLegOutput])),
});

export const commuteAdviceOutput = z.object({
  from: originOutput.unwrap(),
  to: originOutput.unwrap(),
  request: z.object({ kind: z.enum(['depart_at', 'arrive_by']), time: z.string() }),
  live_check: liveCheckOutput,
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

/**
 * Sent as the tool result's `_meta`: what a client needs to draw and phrase the answer, and a model does not.
 * `paths[o][l]` is the encoded polyline of `options[o].legs[l]`, in the direction of travel. A walk follows the streets, or is a straight line where none are mapped.
 */
export const commuteAdviceMeta = z.object({
  'ottawamcp/paths': z.array(z.array(z.string())),
  'ottawamcp/search': z.object({
    no_transit: z.enum(['no_stop_near_origin', 'no_stop_near_destination', 'no_service']).nullable(),
    widened: z.boolean(),
  }),
});

export type CommuteAdviceMeta = z.infer<typeof commuteAdviceMeta>;
export type CommuteAdviceResult = z.infer<typeof commuteAdviceOutput>;
type OptionResult = z.infer<typeof optionOutput>;
type LegResult = OptionResult['legs'][number];

export const commuteAdviceDescription =
  'Plan an OC Transpo trip (bus and O-Train) between two places in Ottawa, and list the City of Ottawa road events on ' +
  'the streets its buses use. Use it for "how do I get from A to B", "when should I leave" or "what could affect my ' +
  'commute". Give depart_at (default now) or arrive_by. Each place is a stop_code or a latitude and longitude: call ' +
  'find_stop first for a stop or station name, or find_place for a street address or landmark. Buses in the next few hours run at ' +
  'OC Transpo’s live predicted times, and cancelled ones are left out, when live_check is "checked". The O-Train and later ' +
  'trips use the timetable. This tool cannot see OC Transpo detours, and a road event on the route does not say whether or ' +
  'how long a bus will be held up.';

type Place = { readonly origin: NonNullable<Origin>; readonly points: readonly LatLon[] };
type RoadFeed = { readonly check: CommuteAdviceResult['road_check']; readonly events: readonly RoadEvent[] };

export async function commuteAdvice(
  deps: { schedule: Schedule | null; live: LiveFeed; traffic: TrafficFeeds; now: Temporal.Instant },
  input: z.output<typeof commuteAdviceInput>,
): Promise<{ result: CommuteAdviceResult; meta: CommuteAdviceMeta }> {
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

  const [live, roads] = await Promise.all([deps.live.trips(), readRoadEvents(deps.traffic, input.language)]);
  const trips = live.status === 'checked' ? live.feed : null;
  const timetable = schedule.timetable();
  // The search reaches a day away from `time`, and the service day before that can still run after midnight.
  const dayOffsets = kind === 'depart_at' ? [-1, 0, 1] : [-2, -1, 0];
  const when: When = { kind, time: kind === 'depart_at' ? Math.ceil(unixSeconds(time)) : Math.floor(unixSeconds(time)) };
  const plan = planJourneys({
    network: timetable.network,
    days: dayOffsets.map((days) => timetable.serviceDay(date.add({ days }), trips)),
    from: from.points,
    to: to.points,
    when,
    limit: input.limit,
  });

  const iso = (seconds: number) => isoTime(instantOf(seconds), timezone);
  const planned = plan.options.map((option) => {
    const paths = option.legs.map((leg) => legPath(leg, timetable, from.points, to.points));
    return { option: describeOption(option, paths, timetable, roads.events, iso), paths };
  });
  if (plan.walkOnly) planned.push({ option: describeWalkOnly(plan.walkOnly.walk, when, iso), paths: [plan.walkOnly.path()] });
  planned.sort(({ option: a }, { option: b }) =>
    kind === 'depart_at' ? compareTimes(a.arrive_at, b.arrive_at) : compareTimes(b.leave_at, a.leave_at),
  );

  return {
    result: {
      from: from.origin,
      to: to.origin,
      request: { kind, time: isoTime(time, timezone) },
      live_check: liveCheck(live, timezone),
      options: withLabels(
        planned.map(({ option }) => option),
        roads.check.status === 'checked',
      ),
      road_check: roads.check,
      notes: notesFor(plan, when, live, schedule, deps.now),
    },
    meta: {
      'ottawamcp/paths': planned.map(({ paths }) => paths.map(encodePolyline)),
      'ottawamcp/search': { no_transit: plan.noTransit, widened: plan.widened },
    },
  };
}

type Path = readonly LatLon[];

function legPath(leg: Leg, timetable: Timetable, from: Path, to: Path): Path {
  if (leg.kind === 'ride') return timetable.path(leg.pattern.id, leg.fromPosition, leg.toPosition);
  return timetable.network.walkPath(leg.fromStop ?? from, leg.toStop ?? to);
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

function describeOption(option: Option, paths: readonly Path[], timetable: Timetable, events: readonly RoadEvent[], iso: Iso): OptionResult {
  const walked = option.legs.reduce((sum, leg) => (leg.kind === 'walk' ? sum + leg.metres : sum), 0);
  return {
    leave_at: iso(option.leave),
    arrive_at: iso(option.arrive),
    duration_minutes: Math.round((option.arrive - option.leave) / 60),
    transfers: option.rides - 1,
    walk_metres: Math.round(walked),
    labels: [],
    legs: option.legs.map((leg, i) => describeLeg(leg, paths[i]!, timetable, events, iso)),
  };
}

function describeLeg(leg: Leg, path: Path, timetable: Timetable, events: readonly RoadEvent[], iso: Iso): LegResult {
  const stop = (id: number) => {
    const { code, name, platform } = timetable.platform(id);
    return { stop_code: code, name, platform };
  };
  if (leg.kind === 'walk') {
    return {
      kind: 'walk',
      from: leg.fromStop === null ? null : stop(leg.fromStop),
      to: leg.toStop === null ? null : stop(leg.toStop),
      depart: iso(leg.depart),
      arrive: iso(leg.depart + leg.seconds),
      metres: Math.round(leg.metres),
    };
  }
  const { pattern, fromPosition, toPosition } = leg;
  const trip = timetable.trip(leg.trip.id);
  const onPath =
    trip.mode === 'bus'
      ? eventsAlongPath(events, path, instantOf(leg.depart), instantOf(leg.arrive))
      : [];
  return {
    kind: 'ride',
    route: trip.route,
    mode: trip.mode,
    headsign: timetable.headsignAt(pattern.id, fromPosition) ?? trip.headsign,
    trip_id: tripRun(leg.trip.date, trip.gtfs_id),
    from: stop(pattern.stops[fromPosition]!),
    to: stop(pattern.stops[toPosition]!),
    status: leg.trip.live ? 'predicted' : 'scheduled',
    depart: iso(leg.depart),
    arrive: iso(leg.arrive),
    scheduled_depart: iso(leg.trip.start + leg.trip.timing.depart[fromPosition]!),
    scheduled_arrive: iso(leg.trip.start + leg.trip.timing.arrive[toPosition]!),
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
  };
}

function describeWalkOnly(walk: Walk, when: When, iso: Iso): OptionResult {
  const leave = when.kind === 'depart_at' ? when.time : when.time - walk.seconds;
  const times = { leave_at: iso(leave), arrive_at: iso(leave + walk.seconds) };
  const metres = Math.round(walk.metres);
  return {
    ...times,
    duration_minutes: Math.round(walk.seconds / 60),
    transfers: 0,
    walk_metres: metres,
    labels: [],
    legs: [{ kind: 'walk', from: null, to: null, depart: times.leave_at, arrive: times.arrive_at, metres }],
  };
}

function withLabels(options: readonly OptionResult[], roadsChecked: boolean): OptionResult[] {
  const earliest = options.map((option) => option.arrive_at).sort(compareTimes)[0];
  const latest = options.map((option) => option.leave_at).sort(compareTimes).at(-1);
  const fewest = Math.min(...options.map((option) => option.transfers));
  return options.map((option) => {
    const rides = option.legs.filter((leg) => leg.kind === 'ride');
    const labels: OptionResult['labels'] = [];
    if (option.arrive_at === earliest) labels.push('earliest_arrival');
    if (option.leave_at === latest) labels.push('latest_departure');
    if (option.transfers === fewest) labels.push('fewest_transfers');
    if (roadsChecked && rides.length > 0 && rides.every((ride) => ride.road_events.length === 0)) labels.push('no_road_events');
    return { ...option, labels };
  });
}

const WINDOW_MINUTES = RULES.windowSeconds / 60;
const SEARCH_HOURS = RULES.maxSearchSeconds / 3600;

function notesFor(plan: Plan, when: When, live: LiveReading, schedule: Schedule, now: Temporal.Instant): string[] {
  const notes = [live.status === 'checked' ? `${LIVE_NOTES.checked} Cancelled trips are left out.` : LIVE_NOTES.unavailable];
  const side = when.kind === 'depart_at' ? 'after' : 'before';
  switch (plan.noTransit) {
    case 'no_stop_near_origin':
      notes.unshift(`No transit trip: no OC Transpo stop with service within ${RULES.accessRadius} m of the start can be reached on foot.`);
      break;
    case 'no_stop_near_destination':
      notes.unshift(`No transit trip: no OC Transpo stop with service within ${RULES.accessRadius} m of the destination can be reached on foot.`);
      break;
    case 'no_service':
      notes.unshift(
        `No transit trip: nothing ${plan.walkOnly ? 'faster than walking ' : ''}is scheduled in the ` +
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
        'Road events are City events near the route. They may affect only one direction, and OC Transpo detours are not included.',
      );
      if (when.time - unixSeconds(now) > 24 * 3600) {
        notes.push('This trip is more than a day ahead. The City feed only shows the events published now.');
      }
  }
  const walks = [...plan.options.flatMap((option) => option.legs.filter((leg) => leg.kind === 'walk')), ...(plan.walkOnly ? [plan.walkOnly.walk] : [])];
  if (walks.some((walk) => walk.estimated)) notes.push('Walks inside a station, or where no streets are mapped, are estimated from straight-line distance.');
  if (walks.some((walk) => !walk.estimated)) notes.push('Walks follow streets and paths from OpenStreetMap, at an average walking speed.');
  return notes;
}

export function commuteAdviceText(result: CommuteAdviceResult): string {
  const placeName = (place: CommuteAdviceResult['from']) =>
    place.stop_code ? `${place.stop_name} (${place.stop_code})` : `${place.latitude}, ${place.longitude}`;
  const day = result.request.time.slice(0, 10);
  const clock = (time: string) => (time.startsWith(day) ? time.slice(11, 16) : `${time.slice(0, 10)} ${time.slice(11, 16)}`);
  const asked = `${result.request.kind === 'depart_at' ? 'leaving from' : 'arriving by'} ${day} ${clock(result.request.time)}`;
  const lines = [`${placeName(result.from)} to ${placeName(result.to)}, ${asked}:`];
  for (const [i, option] of result.options.entries()) {
    const rides = option.legs.filter((leg) => leg.kind === 'ride').length;
    const changes = rides === 0 ? 'walk only' : option.transfers === 0 ? 'direct' : `${option.transfers} transfer${option.transfers > 1 ? 's' : ''}`;
    const labels = option.labels.length > 0 ? ` [${option.labels.join(', ').replaceAll('_', ' ')}]` : '';
    lines.push(
      `${i + 1}. ${clock(option.leave_at)} to ${clock(option.arrive_at)}, ${option.duration_minutes} min, ${changes}, ` +
        `${option.walk_metres} m walking${labels}`,
    );
    for (const leg of option.legs) lines.push(...legLines(leg, clock));
  }
  if (result.road_check.status === 'unavailable') lines.push(`Road events could not be checked: ${result.road_check.reason}`);
  return [...lines, ...result.notes].join('\n');
}

function legLines(leg: LegResult, clock: (time: string) => string): string[] {
  const stopName = (stop: { name: string; platform: string | null }) => (stop.platform ? `${stop.name} (platform ${stop.platform})` : stop.name);
  if (leg.kind === 'walk') {
    return [`   ${clock(leg.depart)} walk ${leg.metres} m to ${leg.to ? stopName(leg.to) : 'the destination'}`];
  }
  const route = leg.mode === 'o-train' ? `O-Train ${leg.route}` : `Route ${leg.route}`;
  return [
    `   ${clock(leg.depart)} ${route} to ${leg.headsign} from ${stopName(leg.from)}, off at ${stopName(leg.to)} ${clock(leg.arrive)} ` +
      `(${lateness(leg.status, leg.scheduled_depart, leg.depart)})`,
    ...leg.road_events.map((event) => {
      const timing = {
        in_effect: 'scheduled during this ride',
        part_time: 'at certain hours only, may not be under way',
        unknown: 'no schedule published',
      }[event.timing];
      return `      ${event.type} ${event.priority}, ${event.distance_m} m from the route, ${timing}: ${event.headline}. ${event.message}`;
    }),
  ];
}
