import * as z from 'zod/v4';
import type { BusNotice } from '../live/bus-notice.ts';
import type { LiveReading } from '../live/live-feed.ts';
import type { AlertKind, ServiceAlert } from '../live/service-alerts.ts';
import { isoTime } from './time.ts';

export const liveCheckOutput = z
  .discriminatedUnion('status', [
    z.object({ status: z.literal('checked'), as_of: z.string().describe('When OC Transpo made its live data.') }),
    z.object({ status: z.literal('unavailable'), reason: z.string() }),
  ])
  .describe('Whether OC Transpo’s live data was available for this answer.');

export function liveCheck(reading: LiveReading<{ readonly at: number }>, timezone: string): z.infer<typeof liveCheckOutput> {
  if (reading.status === 'unavailable') return reading;
  return { status: 'checked', as_of: isoTime(Temporal.Instant.fromEpochMilliseconds(reading.feed.at * 1000), timezone) };
}

export const LIVE_NOTES = {
  checked: 'Predicted times come from the OC Transpo and STO live feeds that answered, and can change. O-Train times are from the timetable.',
  unavailable: 'Scheduled times from the timetable, not live predictions. Delays and cancellations are not known.',
} as const;

/** How many minutes later `expected` reads on a clock than `scheduled`. Negative means early. */
export function minutesLate(scheduled: string, expected: string): number {
  const minute = (time: string) => Math.floor(Date.parse(time) / 60_000);
  return minute(expected) - minute(scheduled);
}

/** "scheduled", "not started yet", "live, on time", "live, 4 min late" or "live, 2 min early", in minutes as a clock shows them. */
export function lateness(status: 'predicted' | 'scheduled', scheduled: string, expected: string, beforeStartTime = false): string {
  if (status === 'scheduled') return 'scheduled';
  const late = minutesLate(scheduled, expected);
  if (late === 0) return beforeStartTime ? 'not started yet' : 'live, on time';
  return `live, ${Math.abs(late)} min ${late > 0 ? 'late' : 'early'}`;
}

export const busNoticeOutput = z
  .discriminatedUnion('state', [
    z.object({ state: z.literal('waiting_to_start') }),
    z.object({ state: z.literal('no_bus_yet') }),
    z.object({ state: z.literal('stuck'), stopped_minutes: z.number().int().describe('How long the bus has reported the same spot, counted from the trip’s start time at the earliest.') }),
  ])
  .nullable()
  .describe(
    'What the live times do not say about the bus. waiting_to_start: the trip should have started and its bus is still at the first stop, so the time can slip. ' +
      'no_bus_yet: the trip should have started and no bus reports running it. stuck: the bus has not moved for stopped_minutes away from ' +
      'the ends of its trip, maybe in traffic, while its prediction may not show it. null when there is nothing to say, the bus feed is down, ' +
      'or the trip is not a timetable bus trip.',
  ) satisfies z.ZodType<BusNotice | null>;

export const alertCheckOutput = liveCheckOutput.describe('Whether OC Transpo’s alerts feed was read for this answer. as_of is when it was read.');

export const AlertKindSchema = z.enum(['elevator', 'service']) satisfies z.ZodType<AlertKind>;

export const serviceAlertOutput = z.object({
  id: z.string(),
  kind: AlertKindSchema.describe('elevator for elevator or escalator notices, service for all other notices.'),
  header: z.string(),
  description: z.string().describe('The start of OC Transpo’s notice. The full notice, with stop tables and maps, is at url.'),
  routes: z.array(z.string()).describe('Route short names the notice names.'),
  stops: z.array(z.string()).describe('Stop codes the notice names.'),
  stations: z.array(z.string()).describe('Normalized station names the notice names in its header.'),
  published: z.string().describe('When OC Transpo posted it. The notice itself says when the change starts and ends.'),
  url: z.string(),
});

export type ServiceAlertResult = z.infer<typeof serviceAlertOutput>;

export function serviceAlertResult(alert: ServiceAlert, timezone: string): ServiceAlertResult {
  const { published, ...rest } = alert;
  return {
    ...rest,
    routes: [...alert.routes],
    stops: [...alert.stops],
    stations: [...alert.stations],
    published: isoTime(Temporal.Instant.fromEpochMilliseconds(published * 1000), timezone),
  };
}

export const alertLine = (alert: ServiceAlertResult) => `OC Transpo alert: ${alert.header.replace(/[.!?]$/, '')}. ${alert.description} ${alert.url}`;
