import { useEffect, useState } from 'react';

const REFRESH_MS = 60_000;

/** Goes up on `everyMs` while the page is visible, and on return to a page that was hidden for longer. */
export function useMinutes(running: boolean, everyMs = REFRESH_MS): number {
  const [minutes, setMinutes] = useState(0);
  useEffect(() => {
    if (!running) return;
    let last = Date.now();
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - last < everyMs) return;
      last = Date.now();
      setMinutes((count) => count + 1);
    };
    const timer = setInterval(check, 5000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [running, everyMs]);
  return minutes;
}
