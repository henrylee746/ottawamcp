'use client';

import { useFeedStatus } from '../use-feed-status.ts';
import { useCopy } from './locale.tsx';

/** STO's required sentence, with the day this timetable was imported or, failing that, the day it runs until. */
export function StoCredit() {
  const { copy } = useCopy();
  const timetable = useFeedStatus().status?.timetable;
  if (!timetable || !('feedEnd' in timetable)) return null;
  return <p className="credits">{copy.credits.sto(timetable.importedOn ?? timetable.feedEnd)}</p>;
}
