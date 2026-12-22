import { useEffect, useState } from 'react';
import type { ScheduledTrain } from '@ottawamcp/server';
import { onDeviceClock, type TrainsReply } from './trains.ts';
import { useMinutes } from './use-minutes.ts';

const REFRESH_MS = 30_000;
const NO_TRAINS: readonly ScheduledTrain[] = [];

async function load(signal: AbortSignal): Promise<TrainsReply> {
  try {
    return await (await fetch('/api/trains', { signal })).json();
  } catch (error) {
    return { ok: false, error: { code: 'NETWORK', message: String(error) } };
  }
}

/** The O-Train trips of the timetable, asked for only while `shown`. The last answer stays while a new one loads, or when it fails. */
export function useTrains(shown: boolean): { readonly trains: readonly ScheduledTrain[]; readonly failed: boolean } {
  const [trains, setTrains] = useState(NO_TRAINS);
  const [failed, setFailed] = useState(false);
  const refresh = useMinutes(shown, REFRESH_MS);
  // A failure is not carried over to the next time the layer is shown.
  if (!shown && failed) setFailed(false);

  useEffect(() => {
    if (!shown) return;
    const controller = new AbortController();
    void load(controller.signal).then((reply) => {
      if (controller.signal.aborted) return;
      setFailed(!reply.ok);
      if (reply.ok) setTrains(onDeviceClock(reply.trains, reply.now, Date.now() / 1000));
    });
    return () => controller.abort();
  }, [shown, refresh]);

  return shown ? { trains, failed } : { trains: NO_TRAINS, failed: false };
}
