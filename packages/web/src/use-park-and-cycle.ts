import { type ParkAndCycleLot, type SeasonStatus, seasonStatus } from '@ottawamcp/server/park-and-cycle';
import { useEffect, useMemo, useState } from 'react';
import { ottawaNow } from './ottawa-time.ts';
import type { ToolFailure } from './tools/caller.ts';
import type { ParkAndCycleReply } from './tools/park-and-cycle.ts';
import { useServerNow } from './use-now.ts';

export type LotWithStatus = ParkAndCycleLot & { readonly status: SeasonStatus };

export type ParkAndCycleState = { /** How often the rider has asked to try again. */ readonly attempt: number } & (
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly lots: readonly LotWithStatus[] }
  | { readonly status: 'failed'; readonly error: ToolFailure; readonly retry: () => void }
);

async function load(signal: AbortSignal): Promise<ParkAndCycleReply> {
  try {
    return await (await fetch('/api/park-and-cycle', { signal })).json();
  } catch (error) {
    return { ok: false, error: { code: 'NETWORK', message: String(error) } };
  }
}

export function useParkAndCycle(): ParkAndCycleState {
  const [reply, setReply] = useState<ParkAndCycleReply | null>(null);
  const [attempt, setAttempt] = useState(0);
  const today = ottawaNow(useServerNow(60_000)).slice(0, 10);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal).then((loaded) => {
      if (!controller.signal.aborted) setReply(loaded);
    });
    return () => controller.abort();
  }, [attempt]);

  return useMemo((): ParkAndCycleState => {
    if (!reply) return { status: 'loading', attempt };
    if (reply.ok) return { status: 'ready', attempt, lots: reply.lots.map((lot) => ({ ...lot, status: seasonStatus(lot.season, today) })) };
    const retry = () => {
      setReply(null);
      setAttempt((count) => count + 1);
    };
    return { status: 'failed', attempt, error: reply.error, retry };
  }, [reply, today, attempt]);
}
