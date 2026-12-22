import type { FeedStatus } from '@ottawamcp/server';
import { useSyncExternalStore } from 'react';

const REFRESH_MS = 60_000;
const CHECK_MS = 5000;

/** `status` is the last one read. `failure` says why the latest read brought none. */
export type FeedStatusRead = { readonly status: FeedStatus | null; readonly failure: 'failed' | 'rate-limited' | null };

const NOTHING: FeedStatusRead = { status: null, failure: null };
let latest = NOTHING;
let readAt = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

async function read() {
  readAt = Date.now();
  try {
    const response = await fetch('/api/status', { cache: 'no-store' });
    if (response.status === 429) latest = { ...latest, failure: 'rate-limited' };
    else if (!response.ok) throw new Error(`HTTP ${response.status}`);
    else latest = { status: (await response.json()) as FeedStatus, failure: null };
  } catch {
    latest = { ...latest, failure: 'failed' };
  }
  for (const listener of listeners) listener();
}

function readWhenDue() {
  if (document.visibilityState === 'visible' && Date.now() - readAt >= REFRESH_MS) void read();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    void read();
    timer = setInterval(readWhenDue, CHECK_MS);
    document.addEventListener('visibilitychange', readWhenDue);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    latest = NOTHING;
    clearInterval(timer);
    document.removeEventListener('visibilitychange', readWhenDue);
  };
}

/** `/api/status`, read once for every component that shows it, then once a minute while the page is visible. */
export function useFeedStatus(): FeedStatusRead {
  return useSyncExternalStore(subscribe, () => latest, () => NOTHING);
}
