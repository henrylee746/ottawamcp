import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import type { Schedule } from '../schedule/schedule.ts';

/** Reads an ISO 8601 time, taking one without an offset as local time in `timeZone`. */
export function parseTime(text: string, timeZone: string): Temporal.Instant {
  try {
    return Temporal.Instant.from(text);
  } catch {
    try {
      return Temporal.PlainDateTime.from(text).toZonedDateTime(timeZone).toInstant();
    } catch {
      throw new ToolError('INVALID_INPUT', `"${text}" is not an ISO 8601 date-time, e.g. 2026-12-18T08:00.`, `« ${text} » n’est pas une date-heure ISO 8601, p. ex. 2026-12-18T08:00.`);
    }
  }
}

/** The local date of `time`, or an error when the loaded timetable does not cover it. */
export function requireFeedDate(schedule: Schedule, time: Temporal.Instant): Temporal.PlainDate {
  return inFeed(schedule, time.toZonedDateTimeISO(schedule.timezone).toPlainDate());
}

export const serviceDateInput = z
  .string()
  .optional()
  .describe('Service day as YYYY-MM-DD, e.g. "2026-12-19". Defaults to today in Ottawa. Trips of a service day can run past midnight.');

/** The service day `text` names, or today in Ottawa without it. An error when it is not YYYY-MM-DD or the loaded timetable does not cover it. */
export function requireServiceDate(schedule: Schedule, text: string | undefined, now: Temporal.Instant): Temporal.PlainDate {
  return text === undefined ? requireFeedDate(schedule, now) : inFeed(schedule, parseDate(text));
}

function parseDate(text: string): Temporal.PlainDate {
  const invalid = () => new ToolError('INVALID_INPUT', `"${text}" is not a date as YYYY-MM-DD, e.g. 2026-12-19.`, `« ${text} » n’est pas une date AAAA-MM-JJ, p. ex. 2026-12-19.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw invalid();
  try {
    return Temporal.PlainDate.from(text);
  } catch {
    throw invalid();
  }
}

function inFeed(schedule: Schedule, date: Temporal.PlainDate): Temporal.PlainDate {
  const { feedStart, feedEnd } = schedule;
  if (Temporal.PlainDate.compare(date, feedStart) < 0 || Temporal.PlainDate.compare(date, feedEnd) > 0) {
    throw new ToolError(
      'OUT_OF_FEED_RANGE',
      `The loaded timetable covers ${feedStart} to ${feedEnd}; ${date} is outside it. ` +
        'Pick a time in that range, or rebuild with `bun run build:gtfs` for a newer timetable.',
      `L’horaire chargé couvre du ${feedStart} au ${feedEnd}; le ${date} est hors de cette période. ` +
        'Choisissez une heure dans cette période, ou reconstruisez avec `bun run build:gtfs` pour un horaire plus récent.',
    );
  }
  return date;
}

export function isoTime(instant: Temporal.Instant, timeZone: string): string {
  return instant.toZonedDateTimeISO(timeZone).toString({ timeZoneName: 'never', smallestUnit: 'second' });
}

/** `secs` after the service-day `origin` as HH:MM on a clock in `timeZone`. */
export function clockTime(origin: Temporal.Instant, secs: number, timeZone: string): string {
  return origin.add({ seconds: secs }).toZonedDateTimeISO(timeZone).toPlainTime().toString({ smallestUnit: 'minute' });
}
