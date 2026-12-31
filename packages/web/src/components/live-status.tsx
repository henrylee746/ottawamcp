'use client';

import type { BusNotice } from '@ottawamcp/server';
import type { Copy } from '../copy.ts';
import { clock, lateMinutes } from '../ottawa-time.ts';
import type { ToolState } from '../tools/client.ts';
import { useServerNow } from '../use-now.ts';
import { useCopy } from './locale.tsx';

const LIVE_HORIZON_MS = 45 * 60_000;

type Ride = { status: string; scheduled: string; expected: string; mode?: string; liveChecked?: boolean; beforeStartTime?: boolean; dueToStart?: boolean };

export function busNoticeText(notice: BusNotice, copy: Copy): string {
  if (notice.state === 'waiting_to_start') return copy.busWaiting;
  if (notice.state === 'no_bus_yet') return copy.busNone;
  return copy.busStuck(notice.stopped_minutes);
}

/** How old the bus positions on a map are, or why there are none. */
export function BusesAsOf({ answer }: { answer: ToolState<'live_buses'> }) {
  const { language, copy } = useCopy();
  if (answer.status === 'failed') return copy.errors[answer.error.code];
  if (answer.status !== 'ready') return null;
  const { live_check: check } = answer.answer;
  return check.status === 'checked' ? copy.busesSeen(clock(check.as_of, language)) : copy.busesUnavailable;
}

export function LiveStatus({ notice, ...ride }: Ride & { notice?: BusNotice | null | undefined }) {
  const { copy } = useCopy();
  const flag = notice && <span className="live live-off">{busNoticeText(notice, copy)}</span>;
  if (notice && notice.state !== 'stuck') return flag;
  return (
    <>
      <Timing {...ride} />
      {flag}
    </>
  );
}

function Timing(ride: Ride) {
  const { copy } = useCopy();
  const nowMs = useServerNow();
  const late = lateMinutes(ride);
  if (late !== null) {
    const unsure = ride.beforeStartTime ? copy.notStarted : ride.dueToStart ? copy.dueToStart : null;
    if (late === 0 && unsure) return <span className="live-note">{unsure}</span>;
    if (ride.beforeStartTime) return <span className="live-note">{late > 0 ? copy.notStartedLate(late) : copy.notStartedEarly(-late)}</span>;
    return <span className={late === 0 ? 'live' : 'live live-off'}>{late === 0 ? copy.onTime : late > 0 ? copy.late(late) : copy.early(-late)}</span>;
  }
  if (ride.mode === 'o-train') return <span className="live-note">{copy.oTrainScheduled}</span>;
  if (!ride.liveChecked) return null;
  return <span className="live-note">{Date.parse(ride.expected) - nowMs > LIVE_HORIZON_MS ? copy.beyondLiveHorizon : copy.noPrediction}</span>;
}
