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
  const { feedStart, feedEnd, timezone } = schedule;
  const date = time.toZonedDateTimeISO(timezone).toPlainDate();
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
