import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import { getOrSet } from '../get-or-set.ts';
import { isSameTrip } from '../live/own-trip.ts';
import {
  DAY_TYPES,
  hourOf,
  resolveDayType,
  type CancelledTrip,
  type DayType,
  type DelaySample,
  type HourCell,
  type HourlySamples,
  type ReliabilityHistory,
} from '../reliability/history.ts';
import { MIN_DAYS, MIN_OBSERVATIONS, MIN_TRIPS, summariseDelays } from '../reliability/stats.ts';
import { type Agency, AgencySchema } from '../schedule/agency.ts';
import { numberOrder, type Schedule } from '../schedule/schedule.ts';
import { fromGtfsDate, toGtfsDate } from '../schedule/service-day.ts';
import { type StopCode, StopCodeSchema } from '../schedule/stop-code.ts';
import { stoCreditFor, stoUpdated } from '../sto-credit.ts';
import { NUMBER_PREFIX } from './find-route.ts';
import { type DeparturesLanguage, fill } from './next-departures-copy.ts';
import { requireSchedule } from './require-schedule.ts';
import { fetchRemoteReliability } from '../reliability/remote.ts';
import { parseTime } from './time.ts';

export const reliabilityInput = z.object({
  agency: AgencySchema.optional().describe('oc-transpo or sto. Defaults to oc-transpo when both operate the route number, or when stop_code is given.'),
  route: z.string().trim().min(1).describe('The OC Transpo or STO bus route, e.g. "7", "Route 7", or "15".'),
  stop_code: StopCodeSchema.optional().describe('4-digit OC Transpo stop code from find_stop, e.g. "3009". Leave out for the whole route. Not available for STO.'),
  hour: z.number().int().min(0).max(23).optional().describe('The hour of the day the bus is scheduled, 0 to 23: 8 is 8:00 to 8:59. Leave out for all day.'),
  time: z
    .string()
    .optional()
    .describe('Instead of hour: "08:15", or an ISO 8601 date-time such as "2026-12-21T08:15", which also sets day_type unless it is given. Only the hour counts.'),
  day_type: z.enum(DAY_TYPES).optional().describe('weekday, saturday or sunday. Leave out for all days.'),
  language: z.enum(['en', 'fr']).default('en').describe('Language of the reply text and the reason. Use "fr" when the user writes in French.'),
});

const matchCounts = {
  n: z.number().int().describe('Observations that match: one per trip and stop.'),
  trips: z.number().int().describe('Distinct trips that match. The same trip id on two service dates counts as two.'),
  days_covered: z.number().int().describe('Distinct service dates that match.'),
};
const thresholds = { min_observations: z.number().int(), min_trips: z.number().int(), min_days: z.number().int() };
const THRESHOLDS = { min_observations: MIN_OBSERVATIONS, min_trips: MIN_TRIPS, min_days: MIN_DAYS };
const cancelledShare = z.number().nullable().describe('Cancelled trips divided by scheduled trips that match. Null when the timetable count is 0 or no day has been recorded.');

const recordingOutput = z.object({
  since: z.string().nullable().describe('When this server recorded its first observation for this scope, as an ISO instant. Null when it has recorded none.'),
  days: z.number().describe('Days since then, to one decimal.'),
});

export const reliabilityOutput = z.object({
  status: z.enum(['ok', 'insufficient_data']).describe('insufficient_data: fewer than min_observations, min_trips or min_days match, so no figure is given.'),
  agency: AgencySchema,
  route: z.string(),
  stop_code: z.string().nullable(),
  stop_name: z.string().nullable(),
  day_type: z.enum(DAY_TYPES).nullable().describe('Null means all days.'),
  hour: z.number().int().nullable().describe('Null means all hours.'),
  ...matchCounts,
  ...thresholds,
  recording: recordingOutput,
  reason: z.string().nullable().describe('Why there is no figure. Null when status is ok.'),
  on_time_share: z.number().nullable().describe('Share of n from 1 minute early to 5 minutes late, 0 to 1.'),
  early_share: z.number().nullable().describe('Share of n more than 1 minute early.'),
  late_share: z.number().nullable().describe('Share of n more than 5 minutes late.'),
  median_delay_seconds: z.number().nullable().describe('Negative is early.'),
  p90_delay_seconds: z.number().nullable().describe('9 in 10 observations were no later than this.'),
  cancelled_share: cancelledShare,
  sto_credit: z.string().nullable().describe("STO's required attribution when agency is sto. Null otherwise."),
});

export type ReliabilityResult = z.infer<typeof reliabilityOutput>;

export const reliabilityDescription =
  'How often an OC Transpo or STO bus route has actually run late, from delays this server recorded from live predictions: ' +
  'share on time (1 minute early to 5 minutes late), share more than 5 minutes late, median and 90th percentile delay, for a route (and optional agency: oc-transpo or sto), ' +
  'optionally at one stop (OC Transpo 4-digit stop_code only), hour of the day and day type (weekday, saturday, sunday). Use it for "how often is route 7 late at stop 3009 around 8 am on weekdays?" or "how reliable is STO route 400?". ' +
  `It answers insufficient_data and gives no figure unless at least ${MIN_OBSERVATIONS} observations, ${MIN_TRIPS} trips and ${MIN_DAYS} distinct days match, which is the answer for a server that began recording recently. ` +
  'These are the live feed’s last prediction before each bus passed, not measured arrivals. cancelled_share is cancelled trips the feed named, divided by scheduled trips. Trips the feed never mentions cannot be counted. The O-Train is not covered. ' +
  'It is history, not a forecast: next_departures and commute_advice use live predictions for a trip being planned. ' +
  'A local server with no history of its own sends reliability queries (agency, route, and optional stop_code, hour, time, day_type and language) to https://ottawatransportmcp.xyz unless OTTAWA_RELIABILITY_URL=off turns that off; the hosted server counts only calls and errors per tool name, not what was asked or who made them.';

const en = {
  route: 'Route {route}',
  stoRoute: 'STO Route {route}',
  atStop: ' at stop {stop}',
  anyDay: 'any day',
  weekday: 'weekdays',
  saturday: 'saturdays',
  sunday: 'sundays',
  allDay: 'all day',
  cancelled: ' Cancelled {share} of scheduled trips.',
  insufficient: '{what}: not enough data to say ({n} of {minN} observations, {trips} of {minTrips} trips, {days} of {minDays} days). {reason}{running}{cancelled} No estimate is given.',
  counts: '{what}: {n} observations from {trips} trips over {days} days.',
  shares: 'On time {onTime} (1 min early to 5 min late), more than 5 min late {late}, more than 1 min early {early}.',
  spread: 'Median {median}, 90th percentile {p90}.{cancelled}',
  lastPrediction: '{running} Delays are the feed\'s last prediction before each bus passed.',
  beganToday: 'Recording began {since}, less than a day ago.',
  oneDay: 'Recording has run for {days} days, since {since}.',
  manyDays: 'Recording has run for {days} days, since {since}.',
  percent: '{number}%',
  late: '{minutes} min late',
  early: '{minutes} min early',
  nothingRecorded: 'No delays have been recorded on this server yet: recording is off or has only just started.',
  unreachable: 'The hosted reliability history could not be reached.',
  unreadable: 'The recorded history could not be read.',
  notEnough: 'Not enough history: {missed}. A share or percentile needs every threshold.',
  missed: '{count} {what} (need {need})',
  observation: 'observation',
  trip: 'trip',
  day: 'day',
};

const fr: typeof en = {
  route: 'Ligne {route}',
  stoRoute: 'Ligne {route} de la STO',
  atStop: ' à l’arrêt {stop}',
  anyDay: 'tous les jours',
  weekday: 'en semaine',
  saturday: 'le samedi',
  sunday: 'le dimanche',
  allDay: 'toute la journée',
  cancelled: ' Voyages prévus annulés : {share}.',
  insufficient: '{what} : pas assez de données pour se prononcer (observations : {n} sur {minN}, voyages : {trips} sur {minTrips}, jours : {days} sur {minDays}). {reason}{running}{cancelled} Aucune estimation n’est donnée.',
  counts: '{what} : {n} observations de {trips} voyages sur {days} jours.',
  shares: 'À l’heure : {onTime} (de 1 min d’avance à 5 min de retard), plus de 5 min de retard : {late}, plus de 1 min d’avance : {early}.',
  spread: 'Médiane : {median}, 90e centile : {p90}.{cancelled}',
  lastPrediction: '{running} Les retards sont la dernière prévision du flux avant le passage de chaque bus.',
  beganToday: 'L’enregistrement a commencé le {since}, il y a moins d’un jour.',
  oneDay: 'L’enregistrement a commencé le {since}, il y a {days} jour.',
  manyDays: 'L’enregistrement a commencé le {since}, il y a {days} jours.',
  percent: '{number} %',
  late: '{minutes} min de retard',
  early: '{minutes} min d’avance',
  nothingRecorded: 'Aucun retard n’a encore été enregistré sur ce serveur : l’enregistrement est désactivé ou vient de commencer.',
  unreachable: 'L’historique de fiabilité hébergé n’a pas pu être joint.',
  unreadable: 'L’historique enregistré n’a pas pu être lu.',
  notEnough: 'Historique insuffisant : {missed}. Une proportion ou un centile exige que chaque seuil soit atteint.',
  missed: '{count} {what} (il en faut {need})',
  observation: 'observation',
  trip: 'voyage',
  day: 'jour',
};

const COPY: Record<DeparturesLanguage, typeof en> = { en, fr };

/** The `reason` when the history file cannot be read. The website does not cache an answer that gives it. */
export const HISTORY_UNREADABLE: readonly string[] = [en.unreadable, fr.unreadable];

const CLOCK_TIME = /^(\d{1,2}):(\d{2})$/;

/** The hour and day type a `time` names. A bare clock time names no day. */
function readTime(time: string, schedule: Schedule, agency: Agency): { hour: number; dayType: DayType | null } {
  const clock = CLOCK_TIME.exec(time.trim());
  if (clock) {
    const hour = Number(clock[1]);
    if (hour > 23 || Number(clock[2]) > 59) {
      throw new ToolError('INVALID_INPUT', `"${time}" is not a time of day. Use 24-hour "08:15".`, `« ${time} » n’est pas une heure. Utilisez le format de 24 heures « 08:15 ».`);
    }
    return { hour, dayType: null };
  }
  const local = parseTime(time, schedule.timezone).toZonedDateTimeISO(schedule.timezone);
  return { hour: local.hour, dayType: resolveDayType(toGtfsDate(local.toPlainDate()), schedule, agency) };
}

type Deps = { schedule: Schedule | null; history: ReliabilityHistory | undefined; now: Temporal.Instant };

/** The OC Transpo or STO bus route (and optional OC Transpo stop) asked about. */
function selectRoute(schedule: Schedule, input: { agency?: Agency | undefined; route: string; stop_code?: StopCode | undefined }) {
  const route = input.route.replace(NUMBER_PREFIX, '');
  const known = schedule.routes.filter((candidate) => candidate.route.toLowerCase() === route.toLowerCase());
  if (known.length === 0) throw new ToolError('UNKNOWN_ROUTE', `No route ${route} in the timetable. Use find_route to look one up.`, `Aucune ligne ${route} à l’horaire. Utilisez find_route pour la trouver.`);
  const of = (agency: Agency) => known.filter((candidate) => candidate.agency === agency);
  const busOf = (agency: Agency) => of(agency).find((candidate) => candidate.mode === 'bus');
  const served =
    input.agency !== undefined
      ? of(input.agency)[0]
      : (busOf('oc-transpo') ?? (input.stop_code !== undefined ? of('oc-transpo')[0] : busOf('sto')) ?? known[0]);
  if (!served) {
    const label = input.agency === 'sto' ? 'STO' : 'OC Transpo';
    throw new ToolError('UNKNOWN_ROUTE', `Route ${route} is not an ${label} route.`, `La ligne ${route} n’est pas une ligne ${input.agency === 'sto' ? 'de la STO' : 'd’OC Transpo'}.`);
  }
  if (served.mode !== 'bus') {
    throw new ToolError(
      'UNKNOWN_ROUTE',
      `Route ${route} is the O-Train, which has no live predictions to record. Reliability covers OC Transpo and STO buses.`,
      `La ligne ${route} est l’O-Train, qui n’a aucune prévision en direct à enregistrer. La fiabilité couvre les autobus d’OC Transpo et de la STO.`,
    );
  }
  if (served.agency === 'sto' && input.stop_code !== undefined) {
    throw new ToolError(
      'INVALID_INPUT',
      'Stop-level reliability is only available for OC Transpo 4-digit stop codes, not STO routes. Leave out stop_code for the whole STO route.',
      'La fiabilité par arrêt n’existe que pour les codes à 4 chiffres d’OC Transpo, et non pour les lignes de la STO. Omettez stop_code pour toute la ligne.',
    );
  }
  const stop = input.stop_code === undefined ? null : schedule.stop(input.stop_code);
  if (input.stop_code !== undefined) {
    if (!stop) throw new ToolError('UNKNOWN_STOP', `No OC Transpo stop has code ${input.stop_code}. Use find_stop to look it up.`, `Aucun arrêt d’OC Transpo n’a le code ${input.stop_code}. Utilisez find_stop pour le trouver.`);
    if (!stop.routes.some((ref) => ref.route === served.route)) {
      const there = stop.routes.map((ref) => ref.route).join(', ');
      throw new ToolError(
        'UNKNOWN_ROUTE',
        `Route ${served.route} is not scheduled at stop ${stop.code}. Routes there: ${there || 'none'}.`,
        `La ligne ${served.route} n’est pas à l’horaire à l’arrêt ${stop.code}. Lignes à cet arrêt : ${there || 'aucune'}.`,
      );
    }
  }
  return { served, stop };
}

function recordingOf(since: string | null, now: Temporal.Instant): z.output<typeof recordingOutput> {
  const days = since === null ? 0 : Math.round((now.epochMilliseconds - Temporal.Instant.from(since).epochMilliseconds) / 8_640_000) / 10;
  return { since, days: Math.max(0, days) };
}

const sampleCounts = { ...matchCounts, cancelled_share: cancelledShare };
const figures = {
  on_time_share: z.number().describe('Share of n from 1 minute early to 5 minutes late, 0 to 1.'),
  early_share: z.number().describe('Share of n more than 1 minute early.'),
  late_share: z.number().describe('Share of n more than 5 minutes late.'),
  median_delay_seconds: z.number().describe('Negative is early.'),
  p90_delay_seconds: z.number().describe('9 in 10 observations were no later than this.'),
};
const okSummary = z.object({ status: z.literal('ok'), ...sampleCounts, ...figures });
const insufficientSummary = z.object({ status: z.literal('insufficient_data'), ...sampleCounts });
export const reliabilitySummaryOutput = z.discriminatedUnion('status', [okSummary, insufficientSummary]);
type ReliabilitySummary = z.output<typeof reliabilitySummaryOutput>;

const cellOf = { day_type: z.enum(DAY_TYPES), hour: z.number().int().min(0).max(23) };
export const reliabilityCellOutput = z.discriminatedUnion('status', [okSummary.extend(cellOf), insufficientSummary.extend(cellOf)]);
export type ReliabilityCellResult = z.output<typeof reliabilityCellOutput>;

const NO_SAMPLE: DelaySample = { delays: [], trips: 0, days: 0 };

/** Figures only when every threshold is met. */
function summaryOf(sample: DelaySample, cancelledShare: number | null): ReliabilitySummary {
  const counts = { n: sample.delays.length, trips: sample.trips, days_covered: sample.days, cancelled_share: cancelledShare };
  const summary = summariseDelays(sample.delays);
  if (!summary || summary.n < MIN_OBSERVATIONS || sample.trips < MIN_TRIPS || sample.days < MIN_DAYS) return { status: 'insufficient_data', ...counts };
  return {
    status: 'ok',
    ...counts,
    on_time_share: round(summary.onTime),
    early_share: round(summary.early),
    late_share: round(summary.late),
    median_delay_seconds: summary.median,
    p90_delay_seconds: summary.p90,
  };
}

export function reliability(deps: Deps, input: z.output<typeof reliabilityInput>): ReliabilityResult {
  const schedule = requireSchedule(deps.schedule);
  const { served, stop } = selectRoute(schedule, input);
  if (input.hour !== undefined && input.time !== undefined) throw new ToolError('INVALID_INPUT', 'Give hour or time, not both.');
  const named = input.time === undefined ? null : readTime(input.time, schedule, served.agency);
  const hour = input.hour ?? named?.hour ?? null;
  const dayType = input.day_type ?? named?.dayType ?? null;

  const selection = {
    agency: served.agency,
    route: served.route,
    stop_code: stop?.code ?? null,
    stop_name: stop?.name ?? null,
    day_type: dayType,
    hour,
    ...THRESHOLDS,
  };
  const query = { agency: served.agency, route: served.route, stop: stop?.code ?? null, dayType, hour };
  const copy = COPY[input.language];
  let sample = NO_SAMPLE;
  let cancelledShare: number | null = null;
  let since: string | null = null;
  let problem: string | null = null;
  try {
    sample = deps.history?.delays(query) ?? NO_SAMPLE;
    cancelledShare = cancelledShareOf(schedule, deps.history, query);
    since = deps.history?.recordingSince(served.agency) ?? null;
  } catch (error) {
    console.error('ottawamcp reliability history could not be read:', error);
    problem = copy.unreadable;
  }
  const recording = recordingOf(since, deps.now);
  const sto_credit = served.agency === 'sto' ? stoCreditFor(input.language, schedule) : null;
  const summary = summaryOf(sample, cancelledShare);
  if (summary.status === 'ok') return { ...selection, ...summary, recording, reason: null, sto_credit };
  const reason = problem ?? (since === null ? copy.nothingRecorded : missedThresholds(sample, copy));
  return {
    ...selection,
    ...summary,
    recording,
    reason,
    on_time_share: null,
    early_share: null,
    late_share: null,
    median_delay_seconds: null,
    p90_delay_seconds: null,
    sto_credit,
  };
}

export const reliabilityRouteSchema = z.object({ agency: AgencySchema, route: z.string(), name: z.string() });
export type ReliabilityRoute = z.infer<typeof reliabilityRouteSchema>;

export const reliabilityRoutesOutput = z.object({
  recording: recordingOutput,
  sto_updated: z.string().nullable().describe('Date to show in STO attribution when STO routes are present, as YYYY-MM-DD.'),
  problem: z.string().nullable().describe('Why the recorded history could not be read. Null when it could.'),
  routes: z.array(reliabilityRouteSchema).describe('OC Transpo and STO bus routes, ordered by agency then route number.'),
});

/** One entry per agency and bus route number, its names joined when the timetable gives it several. */
function busRoutes(schedule: Schedule): ReliabilityRoute[] {
  const names = new Map<string, { agency: Agency; route: string; names: Set<string> }>();
  for (const { route, agency, mode, name } of schedule.routes) {
    if ((agency !== 'oc-transpo' && agency !== 'sto') || mode !== 'bus') continue;
    const key = `${agency}\0${route}`;
    const entry = names.get(key) ?? { agency, route, names: new Set<string>() };
    names.set(key, entry);
    if (name !== '') entry.names.add(name);
  }
  return [...names.values()]
    .map(({ agency, route, names: known }) => ({ agency, route, name: [...known].join(' / ') }))
    .sort((a, b) => a.agency.localeCompare(b.agency) || numberOrder.compare(a.route, b.route));
}

export function reliabilityRoutes(deps: Deps): z.output<typeof reliabilityRoutesOutput> {
  const schedule = requireSchedule(deps.schedule);
  const routes = busRoutes(schedule);
  const hasSto = routes.some((entry) => entry.agency === 'sto');
  let since: string | null = null;
  let problem: string | null = null;
  try {
    since = deps.history?.recordingSince() ?? null;
  } catch (error) {
    console.error('ottawamcp reliability history could not be read:', error);
    problem = en.unreadable;
  }
  const sto_updated = hasSto ? stoUpdated(null, schedule.importedOn(), schedule.feedEnd.toString()) : null;
  return { recording: recordingOf(since, deps.now), sto_updated, problem, routes };
}

export const reliabilityGridInput = reliabilityInput.pick({ agency: true, route: true }).extend({
  stop_code: StopCodeSchema.optional().describe('4-digit OC Transpo stop code. Leave out for the whole route. Not available for STO.'),
});

export const reliabilityGridOutput = z.object({
  agency: AgencySchema,
  route: z.string(),
  route_name: z.string(),
  stop_code: z.string().nullable(),
  stop_name: z.string().nullable(),
  recording: recordingOutput,
  ...thresholds,
  problem: z.string().nullable().describe('Why the recorded history could not be read. Null when it could.'),
  overall: reliabilitySummaryOutput.describe('All days and hours.'),
  cells: z.array(reliabilityCellOutput).describe('Every day type and hour, weekday 0 to 23, then saturday, then sunday.'),
  sto_credit: z.string().nullable(),
});

export type ReliabilityGridResult = z.output<typeof reliabilityGridOutput>;

/** `reliability` for the route, or one OC Transpo stop of it, at every day type and hour, and at all of them, from one read of the history. */
export function reliabilityGrid(deps: Deps, input: z.output<typeof reliabilityGridInput>): ReliabilityGridResult {
  const schedule = requireSchedule(deps.schedule);
  const { served, stop } = selectRoute(schedule, input);
  const stopCode = stop?.code ?? null;
  let read: { samples: HourlySamples; shares: CancelledShares; since: string | null } = {
    samples: { overall: NO_SAMPLE, cells: new Map() },
    shares: { overall: null, cells: new Map() },
    since: null,
  };
  let problem: string | null = null;
  try {
    if (deps.history) {
      read = {
        samples: deps.history.sampleByHour(served.route, stopCode, served.agency),
        shares: cancelledSharesByHour(schedule, deps.history, served.agency, served.route, stopCode),
        since: deps.history.recordingSince(served.agency),
      };
    }
  } catch (error) {
    console.error('ottawamcp reliability history could not be read:', error);
    problem = en.unreadable;
  }
  const { samples, shares, since } = read;
  const cells = DAY_TYPES.flatMap((day_type) =>
    Array.from({ length: 24 }, (_, hour): ReliabilityCellResult => {
      const key: HourCell = `${day_type}:${hour}`;
      return { day_type, hour, ...summaryOf(samples.cells.get(key) ?? NO_SAMPLE, shares.cells.get(key) ?? null) };
    }),
  );
  return {
    agency: served.agency,
    route: served.route,
    route_name: busRoutes(schedule).find((entry) => entry.agency === served.agency && entry.route === served.route)?.name ?? served.name,
    stop_code: stopCode,
    stop_name: stop?.name ?? null,
    recording: recordingOf(since, deps.now),
    ...THRESHOLDS,
    problem,
    overall: summaryOf(samples.overall, shares.overall),
    cells,
    sto_credit: served.agency === 'sto' ? stoCreditFor('en', schedule) : null,
  };
}

function missedThresholds({ delays, trips, days }: DelaySample, copy: typeof en): string {
  const missed = ([[delays.length, copy.observation, MIN_OBSERVATIONS], [trips, copy.trip, MIN_TRIPS], [days, copy.day, MIN_DAYS]] as const)
    .filter(([count, , need]) => count < need)
    .map(([count, what, need]) => fill(copy.missed, { count, what: `${what}${count === 1 ? '' : 's'}`, need }))
    .join(', ');
  return fill(copy.notEnough, { missed });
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
    return reliabilityOutput.parse(await (deps.fetchRemote ?? fetchRemoteReliability)(deps.remote, input));
  } catch (error) {
    console.error('ottawamcp hosted reliability history could not be reached:', error);
    return {
      ...local,
      reason: COPY[input.language].unreachable,
    };
  }
}

const round = (share: number) => Math.round(share * 1000) / 1000;

const hoursWithoutTimetable = (trip: CancelledTrip, stop: string | null) => new Set(stop === null ? [hourOf(trip.start)] : []);

function cancelledHours(schedule: Schedule, trip: CancelledTrip, stop: string | null): Set<number> {
  const times = schedule.tripTimes(trip.trip);
  if (!times || !isSameTrip(times, trip.route)) return hoursWithoutTimetable(trip, stop);
  return new Set([...times.calls.values()].filter((call) => stop === null || call.stop === stop).map((call) => hourOf(call.depart)));
}

type CancelledShares = { readonly overall: number | null; readonly cells: ReadonlyMap<HourCell, number | null> };

/** `cancelledShareOf` for every day type and hour, and for all of them, asking the timetable about each covered date and cancelled trip once. */
function cancelledSharesByHour(schedule: Schedule, history: ReliabilityHistory, agency: Agency, route: string, stop: StopCode | null): CancelledShares {
  const scheduled = new Map<HourCell, number>();
  const coveredCells = new Map<HourCell, Set<number>>();
  const coveredOverall = new Set<number>();
  const seenDates = new Set<number>();
  let scheduledOverall = 0;
  const cancelled = new Map<HourCell, number>();
  const seenCancelled = new Set<string>();
  let cancelledOverall = 0;
  for (const dayType of DAY_TYPES) {
    for (const date of history.coveredDates(route, dayType, agency)) {
      const serviceDate = fromGtfsDate(date);
      if (!seenDates.has(date)) {
        seenDates.add(date);
        const count = schedule.scheduledTrips({ agency, route, stop, serviceDate, hour: null });
        scheduledOverall += count;
        if (count > 0) coveredOverall.add(date);
      }
      for (const [hour, n] of schedule.scheduledTripsByHour({ agency, route, stop, serviceDate })) {
        const key: HourCell = `${dayType}:${hour}`;
        scheduled.set(key, (scheduled.get(key) ?? 0) + n);
        if (n > 0) getOrSet(coveredCells, key, () => new Set()).add(date);
      }
    }
    for (const trip of history.cancellations({ agency, route, dayType })) {
      const hours = cancelledHours(schedule, trip, stop);
      const id = `${trip.date}:${trip.trip}`;
      if (hours.size > 0 && coveredOverall.has(trip.date) && !seenCancelled.has(id)) {
        seenCancelled.add(id);
        cancelledOverall += 1;
      }
      for (const hour of hours) {
        const key: HourCell = `${dayType}:${hour}`;
        if (coveredCells.get(key)?.has(trip.date)) cancelled.set(key, (cancelled.get(key) ?? 0) + 1);
      }
    }
  }
  const share = (count: number, of: number) => (of === 0 ? null : round(count / of));
  return {
    overall: share(cancelledOverall, scheduledOverall),
    cells: new Map([...scheduled].map(([key, n]) => [key, share(cancelled.get(key) ?? 0, n)])),
  };
}

function cancelledShareOf(
  schedule: Schedule,
  history: ReliabilityHistory | undefined,
  { agency, route, stop, dayType, hour }: { agency: Agency; route: string; stop: StopCode | null; dayType: DayType | null; hour: number | null },
): number | null {
  if (!history) return null;
  const covered = new Set<number>();
  let scheduled = 0;
  for (const date of history.coveredDates(route, dayType, agency)) {
    const count = schedule.scheduledTrips({ agency, route, stop, serviceDate: fromGtfsDate(date), hour });
    scheduled += count;
    if (count > 0) covered.add(date);
  }
  if (scheduled === 0) return null;
  const cancelled = history.cancellations({ agency, route, dayType }).filter((trip) => {
    if (!covered.has(trip.date)) return false;
    const hours = cancelledHours(schedule, trip, stop);
    return hour === null ? hours.size > 0 : hours.has(hour);
  });
  return round(cancelled.length / scheduled);
}

const percent = (share: number, copy: typeof en) => fill(copy.percent, { number: Math.round(share * 100) });
/** "2.5 min late", "0.5 min early" or "0 min", with a decimal comma in French. */
function minutes(seconds: number, language: DeparturesLanguage): string {
  const m = Math.round((Math.abs(seconds) / 60) * 10) / 10;
  return m === 0 ? '0 min' : fill(seconds < 0 ? COPY[language].early : COPY[language].late, { minutes: m.toLocaleString(`${language}-CA`) });
}

function runningFor({ since, days }: ReliabilityResult['recording'], language: DeparturesLanguage): string {
  const copy = COPY[language];
  const when = (since ?? '').slice(0, 10);
  if (days < 1) return fill(copy.beganToday, { since: when });
  const shown = days === Math.round(days) ? String(days) : days.toLocaleString(`${language}-CA`, { minimumFractionDigits: 1 });
  return fill(days < 2 ? copy.oneDay : copy.manyDays, { days: shown, since: when });
}

export function reliabilityText(result: ReliabilityResult, language: DeparturesLanguage = 'en'): string {
  const copy = COPY[language];
  const day = result.day_type === null ? copy.anyDay : copy[result.day_type];
  const hour = result.hour === null ? copy.allDay : `${String(result.hour).padStart(2, '0')}:00-${String(result.hour).padStart(2, '0')}:59`;
  const where = result.stop_code === null ? '' : fill(copy.atStop, { stop: [result.stop_code, result.stop_name].filter((part) => part !== null).join(' ') });
  const what = `${fill(result.agency === 'sto' ? copy.stoRoute : copy.route, { route: result.route })}${where}, ${day}, ${hour}`;
  const cancelled = result.cancelled_share !== null && result.cancelled_share > 0 ? fill(copy.cancelled, { share: percent(result.cancelled_share, copy) }) : '';
  const counts = { what, n: result.n, trips: result.trips, days: result.days_covered };
  if (result.status === 'insufficient_data') {
    const running = result.recording.since === null ? '' : ` ${runningFor(result.recording, language)}`;
    const thresholds = { minN: result.min_observations, minTrips: result.min_trips, minDays: result.min_days };
    const said = fill(copy.insufficient, { ...counts, ...thresholds, reason: result.reason ?? '', running, cancelled });
    return result.sto_credit ? `${said}\n${result.sto_credit}` : said;
  }
  return [
    fill(copy.counts, counts),
    fill(copy.shares, { onTime: percent(result.on_time_share!, copy), late: percent(result.late_share!, copy), early: percent(result.early_share!, copy) }),
    fill(copy.spread, { median: minutes(result.median_delay_seconds!, language), p90: minutes(result.p90_delay_seconds!, language), cancelled }),
    fill(copy.lastPrediction, { running: runningFor(result.recording, language) }),
    ...(result.sto_credit ? [result.sto_credit] : []),
  ].join('\n');
}
