import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import { type BusNotice, type BusNotices, busNotices } from '../live/bus-notice.ts';
import { extraDestination } from '../live/extra-destination.ts';
import { tripRun } from '../live/feed-message.ts';
import { type LiveReading, MAX_AGE_SECONDS } from '../live/live-feed.ts';
import { type OwnBuses, ownBuses, type OwnTrips, ownTrips } from '../live/own-trip.ts';
import { alertsFor, type ServiceAlerts } from '../live/service-alerts.ts';
import { predict } from '../live/predict.ts';
import type { LiveTrips } from '../live/trip-updates.ts';
import type { LiveBuses } from '../live/vehicles.ts';
import { type Mode, ModeSchema } from '../schedule/mode.ts';
import type { Schedule, ScheduledDeparture, StopSummary } from '../schedule/schedule.ts';
import { serviceDayOrigin, toGtfsDate } from '../schedule/service-day.ts';
import { type StopCode, StopCodeSchema } from '../schedule/stop-code.ts';
import { routeInput } from './find-route.ts';
import { alertCheckOutput, busNoticeOutput, liveCheck, liveCheckOutput, minutesLate, serviceAlertOutput, serviceAlertResult } from './live-check.ts';
import { DEPARTURES_MESSAGES, type DeparturesLanguage, type DeparturesTextCopy, fill, TEXT_COPY, withBusNotice } from './next-departures-copy.ts';
import { requireSchedule } from './require-schedule.ts';
import { isoTime, parseTime, requireFeedDate } from './time.ts';

export const nextDeparturesInput = z.object({
  stop_code: StopCodeSchema.describe('4-digit stop code from find_stop, e.g. "3009". Covers every platform with that code.'),
  route: routeInput.optional().describe('Only this route short name, e.g. "1" (O-Train Line 1) or "95".'),
  limit: z.number().int().min(1).max(50).default(5).describe('Maximum number of departures to return. Cancelled ones come on top of it.'),
  at: z
    .string()
    .optional()
    .describe(
      'Start time as ISO 8601. With an offset ("2026-12-18T08:00-05:00") it is exact; without one ("2026-12-18T08:00") ' +
        'it is Ottawa local time. Defaults to now.',
    ),
  language: z.enum(['en', 'fr']).default('en').describe('Language of the reply text, the note, the OC Transpo alerts and the departures board. Use "fr" when the user writes in French.'),
});

export const nextDeparturesOutput = z.object({
  stop_code: z.string(),
  stop_name: z.string(),
  reference_time: z.string().describe('The time departures are counted from, ISO 8601 with Ottawa offset.'),
  live_check: liveCheckOutput,
  alert_check: alertCheckOutput,
  service_alerts: z
    .array(serviceAlertOutput)
    .describe('OC Transpo notices (detours, stop moves, O-Train disruptions) that name this stop or a route listed here. Times above do not account for them.'),
  note: z.string(),
  departures: z.array(
    z.object({
      route: z.string(),
      mode: ModeSchema,
      headsign: z.string().nullable().describe('The destination. For an extra trip, the name of its last stop, or null when that stop is not in the timetable.'),
      status: z
        .enum(['predicted', 'scheduled', 'cancelled', 'extra'])
        .describe(
          'predicted: OC Transpo expects it at departure_time. scheduled: no prediction, so the timetable time. cancelled: it will not stop here. ' +
            'extra: a bus OC Transpo added that is not in the timetable, expected at departure_time. Give its trip_id to live_buses to see where it is.',
        ),
      departure_time: z.string().describe('The best known departure, ISO 8601 with Ottawa offset.'),
      scheduled_time: z.string().nullable().describe('Departure in the timetable. Later than this means the vehicle is late. null for an extra trip.'),
      minutes_away: z.number().int(),
      platform: z.string().nullable(),
      trip_id: z.string().describe('Identifies this bus trip on this date. Give it to live_buses to see where the bus is.'),
      bus_notice: busNoticeOutput,
      before_start_time: z
        .boolean()
        .describe(
          'true when this trip’s scheduled departure from its first stop is still after the current time, which is not always reference_time. ' +
            'A predicted time that matches scheduled_time then only repeats the timetable.',
        ),
      due_to_start: z
        .boolean()
        .describe(
          'true when this bus trip’s start time has just passed and no bus reports running it yet, before bus_notice says no_bus_yet. ' +
            'A predicted time that matches scheduled_time does not show that the trip has started.',
        ),
    }),
  ),
  next_at: z
    .string()
    .nullable()
    .describe('Start time (ISO 8601 with Ottawa offset) for the next page of departures when more follow in the search window, or null at the end.'),
});

export type NextDeparturesResult = z.infer<typeof nextDeparturesOutput>;

export const nextDeparturesDescription =
  'Upcoming OC Transpo departures (bus and O-Train) at a stop code, across all of its platforms. Buses have live ' +
  'predictions and cancellations for the next few hours when live_check is "checked", and extra buses that are not in the ' +
  'timetable; the O-Train and later departures have timetable times. Returns route, headsign, status, departure time with Ottawa offset, minutes away and platform. ' +
  'Times do not reflect detours, but service_alerts lists OC Transpo’s notices for this stop and the routes listed. ' +
  'Call find_stop first if you only have a stop name. When service has ended for the day, the next service day is searched. ' +
  'When more departures follow, next_at is the `at` to pass for the next page. bus_notice says when a bus has not left its first stop, ' +
  'no bus reports running a trip that should have started, or a bus may be stuck; its minutes_away can then be wrong.';

const SEARCH_DAYS_AHEAD = 7;

/** How late a vehicle can be and still be found, which bounds how far back the timetable is read. */
const MAX_LATE_SECONDS = 2 * 3600;
/** Scheduled departures read beyond the limit, to replace those that turn out to have left early. */
const SPARE = 30;
const NO_LIMIT = 10_000;

type Status = NextDeparturesResult['departures'][number]['status'];
/** `scheduled` is null exactly when `status` is "extra". `headsign` is null for an extra trip whose last stop is not in the timetable. */
type Found = {
  readonly route: string;
  readonly mode: Mode;
  readonly headsign: string | null;
  readonly platform: string | null;
  readonly run: string;
  readonly status: Status;
  readonly at: Temporal.Instant;
  readonly scheduled: Temporal.Instant | null;
  readonly notice: BusNotice | null;
  readonly beforeStartTime: boolean;
  readonly dueToStart: boolean;
};

export function nextDepartures(
  deps: { schedule: Schedule | null; live: LiveReading; buses: LiveReading<LiveBuses>; alerts: LiveReading<ServiceAlerts>; now: Temporal.Instant },
  input: z.output<typeof nextDeparturesInput>,
): NextDeparturesResult {
  const schedule = requireSchedule(deps.schedule);
  const { timezone } = schedule;
  const route = input.route ?? null;
  const stop = stopServing(schedule, input.stop_code, route);

  const reference = input.at === undefined ? deps.now : parseTime(input.at, timezone);
  const today = requireFeedDate(schedule, reference);
  const { feedEnd } = schedule;

  // Yesterday's service day can still run after midnight (times past 24:00:00), so start there.
  const live = ownTrips(schedule, deps.live);
  const trips = live.status === 'checked' ? live.feed : null;
  const buses = ownBuses(schedule, deps.buses);
  const notices = busNotices(schedule, buses);
  let found = trips && buses.status === 'checked' ? extras(schedule, stop.code, route, trips, buses.feed, reference) : [];
  const horizon = today.add({ days: SEARCH_DAYS_AHEAD });
  const lastDay = Temporal.PlainDate.compare(horizon, feedEnd) < 0 ? horizon : feedEnd;
  for (let date = today.subtract({ days: 1 }); Temporal.PlainDate.compare(date, lastDay) <= 0; date = date.add({ days: 1 })) {
    const origin = serviceDayOrigin(date, timezone);
    const boundary = nextBoundary(found, input.limit);
    if (boundary && Temporal.Instant.compare(boundary, origin) <= 0) break;
    const fromSecs = Math.max(0, Math.ceil(reference.since(origin).total('seconds')));
    const query = { code: stop.code, serviceDate: date, route };
    const updates = trips?.byDate.get(toGtfsDate(date));
    const upcomingLimit = updates ? input.limit + 1 + SPARE : input.limit + 1;
    let upcoming = schedule.departures({ ...query, fromSecs, limit: upcomingLimit });
    if (upcoming.length === upcomingLimit && upcoming[0]!.secs === upcoming.at(-1)!.secs) {
      const tieSecs = upcoming[0]!.secs;
      upcoming = [
        ...schedule.departures({ ...query, fromSecs: tieSecs, toSecs: tieSecs + 1, limit: NO_LIMIT }),
        ...schedule.departures({ ...query, fromSecs: tieSecs + 1, limit: updates ? 1 + SPARE : 1 }),
      ];
    }
    const rows = updates
      ? [
          // Departures due earlier that are late enough to still be coming.
          ...schedule.departures({ ...query, fromSecs: fromSecs - MAX_LATE_SECONDS, toSecs: fromSecs, limit: NO_LIMIT }),
          ...upcoming,
        ]
      : upcoming;
    const day = rows
      .map((departure) => withLive(schedule, departure, origin, date, trips, notices, deps.now))
      .filter(({ at }) => Temporal.Instant.compare(at, reference) >= 0);
    found = [...found, ...day].sort((a, b) => Temporal.Instant.compare(a.at, b.at));
  }
  const nextAt = nextBoundary(found, input.limit);
  if (nextAt) found = found.filter(({ at }) => Temporal.Instant.compare(at, nextAt) < 0);

  const routes = route === null ? found.map((departure) => departure.route) : [route];
  const alerts = deps.alerts.status === 'checked' ? alertsFor(deps.alerts.feed.alerts, routes, [stop.code], [stop.name]) : [];
  return {
    stop_code: stop.code,
    stop_name: stop.name,
    reference_time: isoTime(reference, timezone),
    live_check: liveCheck(deps.live, timezone),
    alert_check: liveCheck(deps.alerts, timezone),
    service_alerts: alerts.map((alert) => serviceAlertResult(alert, timezone)),
    note: DEPARTURES_MESSAGES[input.language].note(deps.live.status, found.length > 0 ? null : SEARCH_DAYS_AHEAD),
    departures: found.map((departure) => ({
      route: departure.route,
      mode: departure.mode,
      headsign: departure.headsign,
      status: departure.status,
      departure_time: isoTime(departure.at, timezone),
      scheduled_time: departure.scheduled && isoTime(departure.scheduled, timezone),
      minutes_away: Math.floor(departure.at.since(reference).total('minutes')),
      platform: departure.platform,
      trip_id: departure.run,
      bus_notice: departure.notice,
      before_start_time: departure.beforeStartTime,
      due_to_start: departure.dueToStart,
    })),
    next_at: nextAt && isoTime(nextAt, timezone),
  };
}

/** The stop with `code`, or an error when there is none or `route` is not scheduled there. */
export function stopServing(schedule: Schedule, code: StopCode, route: string | null): StopSummary {
  const stop = schedule.stop(code);
  if (!stop) throw new ToolError('UNKNOWN_STOP', `No OC Transpo stop has code ${code}. Use find_stop to look it up.`, `Aucun arrêt d’OC Transpo n’a le code ${code}. Utilisez find_stop pour le trouver.`);
  if (route !== null && !stop.routes.some((ref) => ref.route === route)) {
    const names = stop.routes.map((ref) => ref.route).join(', ');
    throw new ToolError(
      'UNKNOWN_ROUTE',
      `Route ${route} is not scheduled at stop ${stop.code}. Routes there: ${names || 'none'}.`,
      `La ligne ${route} n’est pas à l’horaire à l’arrêt ${stop.code}. Lignes à cet arrêt : ${names || 'aucune'}.`,
    );
  }
  return stop;
}

const running = (found: readonly Found[]) => found.filter(({ status }) => status !== 'cancelled');

/**
 * Timestamp where the next page starts, keeping tied departure times together on one page so `at: next_at`
 * never repeats a departure or stalls when more than `limit` departures share the same second.
 */
function nextBoundary(found: readonly Found[], limit: number): Temporal.Instant | null {
  const run = running(found);
  const next = run[limit];
  if (!next) return null;
  const last = run[limit - 1]!;
  if (Temporal.Instant.compare(last.at, next.at) < 0) return next.at;
  if (Temporal.Instant.compare(run[0]!.at, last.at) < 0) return last.at;
  return run.find((departure) => Temporal.Instant.compare(departure.at, last.at) > 0)?.at ?? null;
}

/**
 * Calls at this stop, still to come, of trips OC Transpo added. Only those with a bus reporting its position count: the feed
 * also adds trips that no bus runs, some of them copies of a scheduled trip. They are buses, as the O-Train is not in the live feed.
 */
function extras(schedule: Schedule, code: StopCode, route: string | null, trips: OwnTrips, buses: OwnBuses, reference: Temporal.Instant): Found[] {
  const platforms = schedule.platforms(code);
  const reporting = new Set(
    buses.buses.filter((bus) => (bus.feedAt ?? buses.at) - bus.seenAt <= MAX_AGE_SECONDS).map(({ trip }) => tripRun(trip.date, trip.id)),
  );
  return trips.extras.flatMap(({ trip, calls }) => {
    if (trip.id.startsWith('sto:')) return [];
    return calls.flatMap(({ stop, at }): Found[] => {
      if (!reporting.has(tripRun(trip.date, trip.id))) return [];
      const platform = platforms.get(stop);
      const time = Temporal.Instant.fromEpochMilliseconds(at * 1000);
      if (platform === undefined || (route !== null && trip.route !== route) || Temporal.Instant.compare(time, reference) < 0) return [];
      const headsign = extraDestination(schedule, [{ trip, calls }], trip.id);
      return [{ route: trip.route, mode: 'bus', headsign, platform, run: tripRun(trip.date, trip.id), status: 'extra', at: time, scheduled: null, notice: null, beforeStartTime: false, dueToStart: false }];
    });
  });
}

function withLive(
  schedule: Schedule,
  departure: ScheduledDeparture,
  origin: Temporal.Instant,
  date: Temporal.PlainDate,
  trips: LiveTrips | null,
  notices: BusNotices,
  now: Temporal.Instant,
): Found {
  const scheduled = origin.add({ seconds: departure.secs });
  const run = tripRun(toGtfsDate(date), departure.trip.gtfsId);
  const { route, mode, headsign, platform } = departure;
  const notice = () => notices.forRun(toGtfsDate(date), departure.trip.gtfsId);
  const start = schedule.tripEnds(departure.trip.gtfsId)?.start;
  const beforeStartTime = start !== undefined && Temporal.Instant.compare(origin.add({ seconds: start }), now) > 0;
  const dueToStart = !beforeStartTime && notices.awaitingFirstReport(toGtfsDate(date), departure.trip.gtfsId);
  const asScheduled = (status: Status): Found => ({
    route, mode, headsign, platform, run, status, at: scheduled, scheduled, notice: status === 'cancelled' ? null : notice(), beforeStartTime,
    dueToStart: status !== 'cancelled' && dueToStart,
  });
  const update = trips?.byDate.get(toGtfsDate(date))?.get(departure.trip.gtfsId);
  if (!trips || !update) return asScheduled('scheduled');
  if (update.kind === 'cancelled') return asScheduled('cancelled');
  const { sequence, arrive, depart } = schedule.calls(departure.trip);
  const day = origin.epochMilliseconds / 1000;
  const unix = (seconds: ArrayLike<number>) => Array.from(seconds, (second) => day + second);
  const prediction = predict({ sequence, arrive: unix(arrive), depart: unix(depart) }, update, update.feedAt ?? trips.at);
  if (!prediction) return asScheduled('scheduled');
  if (prediction.skipped.includes(departure.position)) return asScheduled('cancelled');
  const at = Temporal.Instant.fromEpochMilliseconds(prediction.depart[departure.position]! * 1000);
  return { route, mode, headsign, platform, run, status: 'predicted', at, scheduled, notice: notice(), beforeStartTime, dueToStart };
}

/** The plain-text reply, in the language the caller asked for. Times stay 24-hour so they read the same in both. */
export function nextDeparturesText(result: NextDeparturesResult, language: DeparturesLanguage = 'en'): string {
  const copy = TEXT_COPY[language];
  const header = fill(copy.header, { code: result.stop_code, name: result.stop_name, time: result.reference_time });
  const lines = result.departures.map((departure) => {
    const route = fill(departure.mode === 'o-train' ? copy.oTrain : copy.route, { route: departure.route });
    const platform = departure.platform ? fill(copy.platform, { platform: departure.platform }) : '';
    const destination = departure.headsign === null ? copy.extraTrip : fill(copy.to, { headsign: departure.headsign });
    const name = `${route} ${destination}: ${departure.departure_time.slice(11, 16)}`;
    if (departure.status === 'cancelled') return `${name} ${copy.cancelled}${platform}`;
    const words = departure.before_start_time
      ? { onTime: copy.notStarted, late: copy.notStartedLate, early: copy.notStartedEarly }
      : { onTime: departure.due_to_start ? copy.dueToStart : copy.liveOnTime, late: copy.liveLate, early: copy.liveEarly };
    const label =
      departure.status === 'extra' ? copy.liveExtra : timing(copy, departure.status, departure.scheduled_time!, departure.departure_time, words);
    const live = withBusNotice(label, departure.bus_notice, copy);
    return `${name} (${fill(copy.minutesAway, { minutes: departure.minutes_away })}${platform}, ${live})`;
  });
  const alerts =
    result.alert_check.status === 'checked'
      ? result.service_alerts.map((alert) =>
          fill(copy.alert, { header: alert.header.replace(/[.!?]$/, ''), description: alert.description, url: alert.url }),
        )
      : [fill(copy.alertsUnchecked, { reason: result.alert_check.reason })];
  const nextPage = result.next_at === null ? [] : [fill(copy.nextPage, { at: result.next_at })];
  return [header, ...lines, ...alerts, ...nextPage, result.note].join('\n');
}

function timing(
  copy: DeparturesTextCopy,
  status: 'predicted' | 'scheduled',
  scheduled: string,
  expected: string,
  words: { readonly onTime: string; readonly late: string; readonly early: string },
): string {
  if (status === 'scheduled') return copy.scheduled;
  const late = minutesLate(scheduled, expected);
  if (late === 0) return words.onTime;
  return fill(late > 0 ? words.late : words.early, { minutes: Math.abs(late) });
}
