/**
 * GTFS times count from "noon minus 12 hours" on the service date, not from midnight, so they stay
 * correct across daylight saving changes.
 */
export function serviceDayOrigin(date: Temporal.PlainDate, timeZone: string): Temporal.Instant {
  return date.toZonedDateTime({ timeZone, plainTime: '12:00' }).toInstant().subtract({ hours: 12 });
}
