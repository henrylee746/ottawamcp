import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import { ModeSchema, type Schedule, type ScheduledDeparture } from '../schedule/schedule.ts';
import { StopCodeSchema } from '../schedule/stop-code.ts';
import { requireSchedule } from './require-schedule.ts';

export const nextDeparturesInput = z.object({
  stop_code: StopCodeSchema.describe('4-digit stop code from find_stop, e.g. "3009". Covers every platform with that code.'),
  route: z.string().trim().min(1).optional().describe('Only this route short name, e.g. "1" (O-Train Line 1) or "95".'),
  limit: z.number().int().min(1).max(20).default(5).describe('Maximum number of departures to return.'),
  at: z
    .string()
    .optional()
    .describe(
      'Start time as ISO 8601. With an offset ("2026-12-18T08:00-05:00") it is exact; without one ("2026-12-18T08:00") ' +
        'it is Ottawa local time. Defaults to now.',
    ),
});

export const nextDeparturesOutput = z.object({
  stop_code: z.string(),
  stop_name: z.string(),
  reference_time: z.string().describe('The time departures are counted from, ISO 8601 with Ottawa offset.'),
  timing: z.literal('scheduled'),
  note: z.string(),
  departures: z.array(
    z.object({
      route: z.string(),
      mode: ModeSchema,
      headsign: z.string(),
      departure_time: z.string().describe('Scheduled departure, ISO 8601 with Ottawa offset.'),
      minutes_away: z.number().int(),
      platform: z.string().nullable(),
    }),
  ),
});

export type NextDeparturesResult = z.infer<typeof nextDeparturesOutput>;

export const nextDeparturesDescription =
  'Upcoming scheduled OC Transpo departures (bus and O-Train) at a stop code, across all of its platforms, from the ' +
  'static GTFS timetable. Returns route, headsign, departure time with Ottawa offset, minutes away and platform. ' +
  'These are timetable times, not live predictions: delays, cancellations and detours are not reflected. ' +
  'Call find_stop first if you only have a stop name. When service has ended for the day, the next service day is searched.';

const SCHEDULED_NOTE = 'Scheduled times from the OC Transpo timetable, not live arrival predictions.';
const SEARCH_DAYS_AHEAD = 7;

/**
 * GTFS times count from "noon minus 12 hours" on the service date, not from midnight, so they stay
 * correct across daylight saving changes.
 */
function serviceDayOrigin(date: Temporal.PlainDate, timeZone: string): Temporal.Instant {
  return date.toZonedDateTime({ timeZone, plainTime: '12:00' }).toInstant().subtract({ hours: 12 });
}

function parseAt(at: string | undefined, now: Temporal.Instant, timeZone: string): Temporal.Instant {
  if (at === undefined) return now;
  try {
    return Temporal.Instant.from(at);
  } catch {
    try {
      return Temporal.PlainDateTime.from(at).toZonedDateTime(timeZone).toInstant();
    } catch {
      throw new ToolError('INVALID_INPUT', `"${at}" is not an ISO 8601 date-time, e.g. 2026-12-18T08:00.`);
    }
  }
}

type Found = ScheduledDeparture & { at: Temporal.Instant };

export function nextDepartures(
  deps: { schedule: Schedule | null; now: Temporal.Instant },
  input: z.output<typeof nextDeparturesInput>,
): NextDeparturesResult {
  const schedule = requireSchedule(deps.schedule);
  const { timezone } = schedule;
  const stop = schedule.stop(input.stop_code);
  if (!stop) throw new ToolError('UNKNOWN_STOP', `No OC Transpo stop has code ${input.stop_code}. Use find_stop to look it up.`);
  const route = input.route ?? null;
  if (route !== null && !stop.routes.some((ref) => ref.route === route)) {
    const served = stop.routes.map((ref) => ref.route).join(', ') || 'none';
    throw new ToolError('UNKNOWN_ROUTE', `Route ${route} is not scheduled at stop ${stop.code}. Routes there: ${served}.`);
  }

  const reference = parseAt(input.at, deps.now, timezone);
  const today = reference.toZonedDateTimeISO(timezone).toPlainDate();
  const { feedStart, feedEnd } = schedule;
  if (Temporal.PlainDate.compare(today, feedStart) < 0 || Temporal.PlainDate.compare(today, feedEnd) > 0) {
    throw new ToolError(
      'OUT_OF_FEED_RANGE',
      `The loaded timetable covers ${feedStart} to ${feedEnd}; ${today} is outside it. ` +
        'Pick a time in that range, or rebuild with `pnpm build:gtfs` for a newer timetable.',
    );
  }

  // Yesterday's service day can still run after midnight (times past 24:00:00), so start there.
  let found: Found[] = [];
  const horizon = today.add({ days: SEARCH_DAYS_AHEAD });
  const lastDay = Temporal.PlainDate.compare(horizon, feedEnd) < 0 ? horizon : feedEnd;
  for (let date = today.subtract({ days: 1 }); Temporal.PlainDate.compare(date, lastDay) <= 0; date = date.add({ days: 1 })) {
    const origin = serviceDayOrigin(date, timezone);
    const last = found[input.limit - 1];
    if (last && Temporal.Instant.compare(last.at, origin) <= 0) break;
    const fromSecs = Math.max(0, Math.ceil(reference.since(origin).total('seconds')));
    const day = schedule
      .departures({ code: stop.code, serviceDate: date, fromSecs, limit: input.limit, route })
      .map((departure) => ({ ...departure, at: origin.add({ seconds: departure.secs }) }));
    found = [...found, ...day].sort((a, b) => Temporal.Instant.compare(a.at, b.at)).slice(0, input.limit);
  }

  const iso = (instant: Temporal.Instant) =>
    instant.toZonedDateTimeISO(timezone).toString({ timeZoneName: 'never', smallestUnit: 'second' });
  return {
    stop_code: stop.code,
    stop_name: stop.name,
    reference_time: iso(reference),
    timing: 'scheduled',
    note:
      found.length > 0
        ? SCHEDULED_NOTE
        : `${SCHEDULED_NOTE} No scheduled departures in the ${SEARCH_DAYS_AHEAD} days after the reference time.`,
    departures: found.map((departure) => ({
      route: departure.route,
      mode: departure.mode,
      headsign: departure.headsign,
      departure_time: iso(departure.at),
      minutes_away: Math.floor(departure.at.since(reference).total('minutes')),
      platform: departure.platform,
    })),
  };
}

export function nextDeparturesText(result: NextDeparturesResult): string {
  const header = `${result.stop_code} ${result.stop_name}, scheduled (not live), from ${result.reference_time}:`;
  if (result.departures.length === 0) return `${header}\n${result.note}`;
  const lines = result.departures.map((departure) => {
    const route = departure.mode === 'o-train' ? `O-Train ${departure.route}` : `Route ${departure.route}`;
    const platform = departure.platform ? `, platform ${departure.platform}` : '';
    return `${route} to ${departure.headsign}: ${departure.departure_time.slice(11, 16)} (${departure.minutes_away} min${platform})`;
  });
  return [header, ...lines].join('\n');
}
