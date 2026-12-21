import { useEffect, useState } from 'react';

const TICK_MS = 5000;

/** The current time in milliseconds, renewed every few seconds while the page is visible, so an age keeps counting. */
export function useNow(everyMs = TICK_MS): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') setNow(Date.now());
    };
    const timer = setInterval(tick, everyMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [everyMs]);
  return now;
}

/** Seconds from `seenAt` (ISO text with an offset) to `nowMs`, never below zero. */
export function secondsSince(seenAt: string, nowMs: number): number {
  return Math.max(0, (nowMs - Date.parse(seenAt)) / 1000);
}
