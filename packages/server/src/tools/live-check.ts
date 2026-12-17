import * as z from 'zod/v4';
import type { LiveReading } from '../live/live-feed.ts';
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
  checked: 'Predicted times come from OC Transpo’s live feed and can change. Other times, and all O-Train times, are from the timetable.',
  unavailable: 'Scheduled times from the OC Transpo timetable, not live predictions. Delays and cancellations are not known.',
} as const;

/** "scheduled", "live, on time", "live, 4 min late" or "live, 2 min early", in minutes as a clock shows them. */
export function lateness(status: 'predicted' | 'scheduled', scheduled: string, expected: string): string {
  if (status === 'scheduled') return 'scheduled';
  const minute = (time: string) => Math.floor(Date.parse(time) / 60_000);
  const late = minute(expected) - minute(scheduled);
  if (late === 0) return 'live, on time';
  return `live, ${Math.abs(late)} min ${late > 0 ? 'late' : 'early'}`;
}
