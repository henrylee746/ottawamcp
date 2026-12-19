import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import { DAY_TYPES, hourOf, type CancelledTrip, type DayType, type ReliabilityHistory } from '../reliability/history.ts';
import { MIN_DAYS, MIN_OBSERVATIONS, MIN_TRIPS, summariseDelays } from '../reliability/stats.ts';
import type { Schedule } from '../schedule/schedule.ts';
import { type StopCode, StopCodeSchema } from '../schedule/stop-code.ts';
import { NUMBER_PREFIX } from './find-route.ts';
import { requireSchedule } from './require-schedule.ts';
import { fetchRemoteReliability } from '../reliability/remote.ts';
import { parseTime } from './time.ts';

export const reliabilityInput = z.object({
  route: z.string().trim().min(1).describe('The OC Transpo route, e.g. "7" or "Route 7".'),
  stop_code: StopCodeSchema.optional().describe('4-digit stop code from find_stop, e.g. "3009". Leave out for the whole route.'),
  hour: z.number().int().min(0).max(23).optional().describe('The hour of the day the bus is scheduled, 0 to 23: 8 is 8:00 to 8:59. Leave out for all day.'),
  time: z
    .string()
    .optional()
    .describe('Instead of hour: "08:15", or an ISO 8601 date-time such as "2026-12-21T08:15", which also sets day_type unless it is given. Only the hour counts.'),
  day_type: z.enum(DAY_TYPES).optional().describe('weekday, saturday or sunday. Leave out for all days.'),
});

const recordingOutput = z.object({
  since: z.string().nullable().describe('When this server recorded its first observation, as an ISO instant. Null when it has recorded none.'),
  days: z.number().describe('Days since then, to one decimal.'),
});

export const reliabilityOutput = z.object({
  status: z.enum(['ok', 'insufficient_data']).describe('insufficient_data: fewer than min_observations, min_trips or min_days match, so no figure is given.'),
  route: z.string(),
  stop_code: z.string().nullable(),
  stop_name: z.string().nullable(),
  day_type: z.enum(DAY_TYPES).nullable().describe('Null means all days.'),
  hour: z.number().int().nullable().describe('Null means all hours.'),
  n: z.number().int().describe('Observations that match: one per trip and stop.'),
  trips: z.number().int().describe('Distinct trips that match. The same trip id on two service dates counts as two.'),
  days_covered: z.number().int().describe('Distinct service dates that match.'),
  min_observations: z.number().int(),
  min_trips: z.number().int(),
  min_days: z.number().int(),
  recording: recordingOutput,
  reason: z.string().nullable().describe('Why there is no figure. Null when status is ok.'),
  on_time_share: z.number().nullable().describe('Share of n from 1 minute early to 5 minutes late, 0 to 1.'),
  early_share: z.number().nullable().describe('Share of n more than 1 minute early.'),
  late_share: z.number().nullable().describe('Share of n more than 5 minutes late.'),
  median_delay_seconds: z.number().nullable().describe('Negative is early.'),
  p90_delay_seconds: z.number().nullable().describe('9 in 10 observations were no later than this.'),
  cancelled_share: z.number().nullable().describe('Cancelled trips divided by scheduled trips that match. Null when the timetable count is 0 or no day has been recorded.'),
});

export type ReliabilityResult = z.infer<typeof reliabilityOutput>;

export const reliabilityDescription =
  'How often an OC Transpo bus route has actually run late, from delays this server recorded from OC Transpo’s live predictions: ' +
  'share on time (1 minute early to 5 minutes late), share more than 5 minutes late, median and 90th percentile delay, for a route, ' +
  'optionally at one stop, hour of the day and day type (weekday, saturday, sunday). Use it for "how often is route 7 late at stop 3009 around 8 am on weekdays?". ' +
  `It answers insufficient_data and gives no figure unless at least ${MIN_OBSERVATIONS} observations, ${MIN_TRIPS} trips and ${MIN_DAYS} distinct days match, which is the answer for a server that began recording recently. ` +
  'These are the live feed’s last prediction before each bus passed, not measured arrivals. cancelled_share is cancelled trips the feed named, divided by scheduled trips. Trips the feed never mentions cannot be counted. STO and the O-Train are not covered. ' +
  'It is history, not a forecast: next_departures and commute_advice use live predictions for a trip being planned. ' +
  'A local server with no history of its own reads the hosted history at ottawa-trip-planner.fly.dev unless OTTAWA_RELIABILITY_URL turns that off.';

const CLOCK_TIME = /^(\d{1,2}):(\d{2})$/;

/** The hour and day type a `time` names. A bare clock time names no day. */
function readTime(time: string, timezone: string): { hour: number; dayType: DayType | null } {
  const clock = CLOCK_TIME.exec(time.trim());
  if (clock) {
    const hour = Number(clock[1]);
    if (hour > 23 || Number(clock[2]) > 59) throw new ToolError('INVALID_INPUT', `"${time}" is not a time of day. Use 24-hour "08:15".`);
    return { hour, dayType: null };
  }
  const local = parseTime(time, timezone).toZonedDateTimeISO(timezone);
  return { hour: local.hour, dayType: local.dayOfWeek === 6 ? 'saturday' : local.dayOfWeek === 7 ? 'sunday' : 'weekday' };
}

export function reliability(
  deps: { schedule: Schedule | null; history: ReliabilityHistory | undefined; now: Temporal.Instant },
  input: z.output<typeof reliabilityInput>,
): ReliabilityResult {
  const schedule = requireSchedule(deps.schedule);
  const route = input.route.replace(NUMBER_PREFIX, '');
  const known = schedule.routes.filter((candidate) => candidate.route.toLowerCase() === route.toLowerCase());
  if (known.length === 0) throw new ToolError('UNKNOWN_ROUTE', `No route ${route} in the timetable. Use find_route to look one up.`);
  const served = known.find((candidate) => candidate.agency === 'oc-transpo');
  if (!served) throw new ToolError('UNKNOWN_ROUTE', `Route ${route} is an STO route. Reliability is recorded for OC Transpo only.`);
  if (served.mode !== 'bus') throw new ToolError('UNKNOWN_ROUTE', `Route ${route} is the O-Train, which has no live predictions to record. Reliability covers OC Transpo buses.`);
  const stop = input.stop_code === undefined ? null : schedule.stop(input.stop_code);
  if (input.stop_code !== undefined) {
    if (!stop) throw new ToolError('UNKNOWN_STOP', `No OC Transpo stop has code ${input.stop_code}. Use find_stop to look it up.`);
    if (!stop.routes.some((ref) => ref.route === served.route)) {
      throw new ToolError('UNKNOWN_ROUTE', `Route ${served.route} is not scheduled at stop ${stop.code}. Routes there: ${stop.routes.map((ref) => ref.route).join(', ') || 'none'}.`);
    }
  }
  if (input.hour !== undefined && input.time !== undefined) throw new ToolError('INVALID_INPUT', 'Give hour or time, not both.');
  const named = input.time === undefined ? null : readTime(input.time, schedule.timezone);
  const hour = input.hour ?? named?.hour ?? null;
  const dayType = input.day_type ?? named?.dayType ?? null;

  const selection = {
    route: served.route,
    stop_code: stop?.code ?? null,
    stop_name: stop?.name ?? null,
    day_type: dayType,
    hour,
    min_observations: MIN_OBSERVATIONS,
    min_trips: MIN_TRIPS,
    min_days: MIN_DAYS,
  };
  let delays: number[] = [];
  let trips = 0;
  let daysCovered = 0;
  let cancelledShare: number | null = null;
  let since: string | null = null;
  let problem: string | null = null;
  try {
    const sample = deps.history?.delays({ route: served.route, stop: stop?.code ?? null, dayType, hour });
    delays = sample?.delays ?? [];
    trips = sample?.trips ?? 0;
    daysCovered = sample?.days ?? 0;
    cancelledShare = cancelledShareOf(schedule, deps.history, { route: served.route, stop: stop?.code ?? null, dayType, hour });
    since = deps.history?.recordingSince() ?? null;
  } catch (error) {
    console.error('ottawamcp reliability history could not be read:', error);
    problem = 'The recorded history could not be read.';
  }
  const days = since === null ? 0 : Math.round((deps.now.epochMilliseconds - Temporal.Instant.from(since).epochMilliseconds) / 8_640_000) / 10;
  const recording = { since, days: Math.max(0, days) };
  const summary = summariseDelays(delays);
  if (summary && summary.n >= MIN_OBSERVATIONS && trips >= MIN_TRIPS && daysCovered >= MIN_DAYS) {
    return {
      status: 'ok',
      ...selection,
      n: summary.n,
      trips,
      days_covered: daysCovered,
      recording,
      reason: null,
      on_time_share: round(summary.onTime),
      early_share: round(summary.early),
      late_share: round(summary.late),
      median_delay_seconds: summary.median,
      p90_delay_seconds: summary.p90,
      cancelled_share: cancelledShare,
    };
  }
  const reason = problem ?? (since === null ? 'No delays have been recorded on this server yet: recording is off or has only just started.' : missedThresholds(delays.length, trips, daysCovered));
  return {
    status: 'insufficient_data',
    ...selection,
    n: delays.length,
    trips,
    days_covered: daysCovered,
    recording,
    reason,
    on_time_share: null,
    early_share: null,
    late_share: null,
    median_delay_seconds: null,
    p90_delay_seconds: null,
    cancelled_share: cancelledShare,
  };
}

function missedThresholds(n: number, trips: number, days: number): string {
  const missed: string[] = [];
  if (n < MIN_OBSERVATIONS) missed.push(`${n} observation${n === 1 ? '' : 's'} (need ${MIN_OBSERVATIONS})`);
  if (trips < MIN_TRIPS) missed.push(`${trips} trip${trips === 1 ? '' : 's'} (need ${MIN_TRIPS})`);
  if (days < MIN_DAYS) missed.push(`${days} day${days === 1 ? '' : 's'} (need ${MIN_DAYS})`);
  return `Not enough history: ${missed.join(', ')}. A share or percentile needs every threshold.`;
}

/** Local history when this server has recorded, else the hosted history when `remote` is set. */
export async function reliabilityAnswer(
  deps: {
    schedule: Schedule | null;
    history: ReliabilityHistory | undefined;
    now: Temporal.Instant;
    remote?: string | null | undefined;
    fetchRemote?: typeof fetchRemoteReliability | undefined;
  },
  input: z.output<typeof reliabilityInput>,
): Promise<ReliabilityResult> {
  const local = reliability(deps, input);
  if (!deps.remote || local.recording.since !== null) return local;
  try {
    const remote = reliabilityOutput.parse(await (deps.fetchRemote ?? fetchRemoteReliability)(deps.remote, input));
    return { ...remote, reason: remote.reason ?? (remote.status === 'ok' ? `Figures from ${deps.remote}.` : remote.reason) };
  } catch (error) {
    console.error('ottawamcp hosted reliability history could not be reached:', error);
    return {
      ...local,
      reason: 'The hosted reliability history could not be reached.',
    };
  }
}

const round = (share: number) => Math.round(share * 1000) / 1000;

function fromGtfsDate(date: number): Temporal.PlainDate {
  return Temporal.PlainDate.from({ year: Math.floor(date / 10_000), month: Math.floor(date / 100) % 100, day: date % 100 });
}

function cancellationMatches(schedule: Schedule, trip: CancelledTrip, stop: string | null, hour: number | null): boolean {
  const times = schedule.tripTimes(trip.trip);
  if (!times) return stop === null && (hour === null || hourOf(trip.start) === hour);
  for (const call of times.calls.values()) {
    if ((stop === null || call.stop === stop) && (hour === null || hourOf(call.depart) === hour)) return true;
  }
  return false;
}

function cancelledShareOf(
  schedule: Schedule,
  history: ReliabilityHistory | undefined,
  query: { route: string; stop: StopCode | null; dayType: DayType | null; hour: number | null },
): number | null {
  if (!history) return null;
  const dates = history.coveredDates(query.route, query.dayType);
  if (dates.length === 0) return null;
  let scheduled = 0;
  for (const date of dates) scheduled += schedule.scheduledTrips({ route: query.route, stop: query.stop, serviceDate: fromGtfsDate(date), hour: query.hour });
  if (scheduled === 0) return null;
  const cancelled = history.cancellations({ route: query.route, dayType: query.dayType }).filter((trip) => cancellationMatches(schedule, trip, query.stop, query.hour)).length;
  return round(cancelled / scheduled);
}

const percent = (share: number) => `${Math.round(share * 100)}%`;
/** "2.5 min late", "0.5 min early" or "0 min". */
const minutes = (seconds: number) => {
  const m = Math.round((Math.abs(seconds) / 60) * 10) / 10;
  return m === 0 ? '0 min' : `${m} min ${seconds < 0 ? 'early' : 'late'}`;
};

function runningFor({ since, days }: ReliabilityResult['recording']): string {
  const when = (since ?? '').slice(0, 10);
  return days < 1 ? `Recording began ${when}, less than a day ago.` : `Recording has run for ${days === Math.round(days) ? days : days.toFixed(1)} days, since ${when}.`;
}

export function reliabilityText(result: ReliabilityResult): string {
  const day = result.day_type === null ? 'any day' : `${result.day_type}s`;
  const hour = result.hour === null ? 'all day' : `${String(result.hour).padStart(2, '0')}:00-${String(result.hour).padStart(2, '0')}:59`;
  const where = result.stop_code === null ? '' : ` at stop ${result.stop_code}${result.stop_name === null ? '' : ` ${result.stop_name}`}`;
  const what = `Route ${result.route}${where}, ${day}, ${hour}`;
  const cancelled = result.cancelled_share !== null && result.cancelled_share > 0 ? ` Cancelled ${percent(result.cancelled_share)} of scheduled trips.` : '';
  if (result.status === 'insufficient_data') {
    const running = result.recording.since === null ? '' : ` ${runningFor(result.recording)}`;
    return `${what}: not enough data to say (${result.n} of ${result.min_observations} observations, ${result.trips} of ${result.min_trips} trips, ${result.days_covered} of ${result.min_days} days). ${result.reason}${running}${cancelled} No estimate is given.`;
  }
  return [
    `${what}: ${result.n} observations from ${result.trips} trips over ${result.days_covered} days.`,
    `On time ${percent(result.on_time_share!)} (1 min early to 5 min late), more than 5 min late ${percent(result.late_share!)}, more than 1 min early ${percent(result.early_share!)}.`,
    `Median ${minutes(result.median_delay_seconds!)}, 90th percentile ${minutes(result.p90_delay_seconds!)}.${cancelled}`,
    `${runningFor(result.recording)} Delays are the feed's last prediction before each bus passed.`,
  ].join('\n');
}
