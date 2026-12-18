'use client';

import type { FeedStatus } from '@ottawamcp/server';
import { useEffect, useState } from 'react';
import { useCopy } from './locale.tsx';

/** STO's required sentence, with the day this timetable was imported or, failing that, the day it runs until. */
export function StoCredit() {
  const { copy } = useCopy();
  const [updated, setUpdated] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void fetch('/api/status', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<FeedStatus>;
      })
      .then((status) => {
        if (!alive) return;
        const timetable = status.timetable;
        if (!('feedEnd' in timetable)) return;
        setUpdated(timetable.importedOn ?? timetable.feedEnd);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  if (updated === null) return null;
  return <p className="credits">{copy.credits.sto(updated)}</p>;
}
