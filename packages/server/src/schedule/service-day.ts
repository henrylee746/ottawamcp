/**
 * GTFS times count from "noon minus 12 hours" on the service date, not from midnight, so they stay
 * correct across daylight saving changes.
 */
export function serviceDayOrigin(date: Temporal.PlainDate, timeZone: string): Temporal.Instant {
  return date.toZonedDateTime({ timeZone, plainTime: '12:00' }).toInstant().subtract({ hours: 12 });
}

export const SERVICE_DATE_OVER_HOUR = 4;

export function runningServiceDate(now: Temporal.Instant, timeZone: string): Temporal.PlainDate {
  const local = now.toZonedDateTimeISO(timeZone);
  const date = local.toPlainDate();
  return local.hour < SERVICE_DATE_OVER_HOUR ? date.subtract({ days: 1 }) : date;
}

export function toGtfsDate(date: Temporal.PlainDate): number {
  return date.year * 10_000 + date.month * 100 + date.day;
}

export function fromGtfsDate(date: number): Temporal.PlainDate {
  return Temporal.PlainDate.from({ year: Math.floor(date / 10_000), month: Math.floor(date / 100) % 100, day: date % 100 });
}

/** SQL defining `active(service)`, the services that run on a date. Bind it with `serviceDateParams`. */
export const ACTIVE_SERVICES = `active(service) AS (
  SELECT service FROM calendar
  WHERE start_date <= :date AND end_date >= :date AND (days & :dayBit) != 0
  EXCEPT SELECT service FROM calendar_dates WHERE date = :date AND added = 0
  UNION SELECT service FROM calendar_dates WHERE date = :date AND added = 1
)`;

export function serviceDateParams(date: Temporal.PlainDate) {
  return { date: toGtfsDate(date), dayBit: 1 << (date.dayOfWeek - 1) };
}
