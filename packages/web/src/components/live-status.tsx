'use client';

import { lateMinutes } from '../ottawa-time.ts';
import { useNow } from '../use-now.ts';
import { useCopy } from './locale.tsx';

const LIVE_HORIZON_MS = 45 * 60_000;

/** "Live, 4 min late" beside a predicted time, or a scheduled caveat for O-Train / beyond the 45-min live window. */
export function LiveStatus(ride: { status: string; scheduled: string; expected: string; mode?: string; liveChecked?: boolean }) {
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
