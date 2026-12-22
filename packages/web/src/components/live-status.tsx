'use client';

import type { BusNotice } from '@ottawamcp/server';
import type { Copy } from '../copy.ts';
import { lateMinutes } from '../ottawa-time.ts';
import { useNow } from '../use-now.ts';
import { useCopy } from './locale.tsx';

const LIVE_HORIZON_MS = 45 * 60_000;

type Ride = { status: string; scheduled: string; expected: string; mode?: string; liveChecked?: boolean };

/** "Waiting for bus to start", "No bus reporting yet" or "May be stuck, not moved in 7 min". */
export function busNoticeText(notice: BusNotice, copy: Copy): string {
  if (notice.state === 'waiting_to_start') return copy.busWaiting;
  if (notice.state === 'no_bus_yet') return copy.busNone;
  return copy.busStuck(notice.stopped_minutes);
}

/**
 * "Live, 4 min late" beside a predicted time, or a scheduled caveat for O-Train / beyond the 45-min live window.
 * A bus that has not started its trip says so instead, and a stuck bus says so below it.
 */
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
  const nowMs = useNow();
  const late = lateMinutes(ride);
  if (late !== null) {
    return <span className={late === 0 ? 'live' : 'live live-off'}>{late === 0 ? copy.onTime : late > 0 ? copy.late(late) : copy.early(-late)}</span>;
  }
  if (ride.mode === 'o-train') return <span className="live-note">{copy.oTrainScheduled}</span>;
  if (ride.liveChecked && Date.parse(ride.expected) - nowMs > LIVE_HORIZON_MS) {
    return <span className="live-note">{copy.beyondLiveHorizon}</span>;
  }
  return null;
}
