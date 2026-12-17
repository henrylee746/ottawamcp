'use client';

import { lateMinutes } from '../ottawa-time.ts';
import { useCopy } from './locale.tsx';

/** "Live, 4 min late" beside a predicted time. Nothing beside a scheduled one. */
export function LiveStatus(ride: { status: string; scheduled: string; expected: string }) {
  const { copy } = useCopy();
  const late = lateMinutes(ride);
  if (late === null) return null;
  return <span className={late === 0 ? 'live' : 'live live-off'}>{late === 0 ? copy.onTime : late > 0 ? copy.late(late) : copy.early(-late)}</span>;
}
