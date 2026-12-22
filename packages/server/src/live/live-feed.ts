import { cached } from '../cached.ts';
import { type LiveTrip, type LiveTrips, readTripUpdates } from './trip-updates.ts';
import { stillBuses } from './still-buses.ts';
import { type LiveBuses, readVehicles } from './vehicles.ts';

export type LiveReading<T = LiveTrips> =
  | { readonly status: 'checked'; readonly feed: T }
  | { readonly status: 'unavailable'; readonly reason: string };

/** Neither reading rejects: without live data every other answer still works from the timetable. */
export type LiveFeed = {
  /** Predictions and cancellations. */
  trips(): Promise<LiveReading>;
  /** Where the buses are. */
  buses(): Promise<LiveReading<LiveBuses>>;
};

const PATHS = {
  trips: 'gtfs-rt-tp/beta/v1/TripUpdates',
  buses: 'gtfs-rt-vp/beta/v1/VehiclePositions',
} as const;
export type FetchLive = (kind: keyof typeof PATHS, apiKey: string) => Promise<Uint8Array>;

const TTL_MS = 30_000;
const TIMEOUT_MS = 5_000;
/** Older data than this says more about the feed than about the buses. */
export const MAX_AGE_SECONDS = 5 * 60;

export const fetchLive: FetchLive = async (kind, apiKey) => {
  const response = await fetch(`https://nextrip-public-api.azure-api.net/octranspo/${PATHS[kind]}?format=protobuf`, {
    headers: { 'Ocp-Apim-Subscription-Key': apiKey },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

/**
 * One copy of each feed, shared by every request and cached for `ttlMs` (30 seconds by default). A resolved failure is
 * kept for that long, so an outage slows few requests. A thrown load is not kept.
 */
export function cachedLiveReading<T extends { readonly at: number }>(
  label: string,
  absent: string | null,
  load: () => Promise<T>,
  clock: () => number,
  ttlMs = TTL_MS,
): () => Promise<LiveReading<T>> {
  if (absent !== null) return async () => ({ status: 'unavailable', reason: absent });
  return cached(ttlMs, clock, async (): Promise<LiveReading<T>> => {
    try {
      const feed = await load();
      if (clock() / 1000 - feed.at > MAX_AGE_SECONDS) {
        return { status: 'unavailable', reason: `${label} has not updated its live feed since ${new Date(feed.at * 1000).toISOString()}.` };
      }
      return { status: 'checked', feed };
    } catch (error) {
      console.error(`ottawamcp live ${label} feed failed:`, error);
      const detail = publicDetail(error);
      const reason = detail ? `${label}’s live feed did not answer: ${detail}.` : `${label}’s live feed did not answer.`;
      return { status: 'unavailable', reason };
    }
  });
}

/** Only messages this server writes itself, as others can hold a request URL with its key. */
const SAFE_MESSAGE = /^(HTTP \d{3}|the live feed has no timestamp|Protobuf data ends in the middle of a (number|field)|Unknown protobuf wire type \d+)$/;

function publicDetail(error: unknown): string | null {
  if (!(error instanceof Error)) return null;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'timed out';
  return SAFE_MESSAGE.test(error.message) ? error.message : null;
}

/** One copy of each OC Transpo feed, shared by every request and fetched at most twice a minute. */
export function createLiveFeed(apiKey: string | undefined, fetchFeed: FetchLive = fetchLive, clock: () => number = Date.now): LiveFeed {
  const absent = apiKey ? null : 'No OC Transpo API key is set up on this server.';
  const still = stillBuses(MAX_AGE_SECONDS);
  return {
    trips: cachedLiveReading('OC Transpo', absent, () => fetchFeed('trips', apiKey!).then(readTripUpdates), clock),
    buses: cachedLiveReading('OC Transpo', absent, () => fetchFeed('buses', apiKey!).then(readVehicles).then(still), clock),
  };
}

/** One live feed made from several. A feed that did not answer is left out. All of them down is unavailable. */
export function mergeLiveFeeds(feeds: readonly LiveFeed[]): LiveFeed {
  const reading = async <T>(read: (feed: LiveFeed) => Promise<LiveReading<T>>, merge: (feeds: readonly T[]) => T): Promise<LiveReading<T>> => {
    const readings = await Promise.all(feeds.map(read));
    const checked = readings.flatMap((item) => (item.status === 'checked' ? [item.feed] : []));
    if (checked.length === 0) {
      const reason = readings.map((item) => (item.status === 'unavailable' ? item.reason : '')).filter(Boolean).join(' ');
      return { status: 'unavailable', reason: reason || 'No live feed is set up on this server.' };
    }
    return { status: 'checked', feed: checked.length === 1 ? checked[0]! : merge(checked) };
  };
  const tripsOnce = keepLast(mergeTrips);
  const busesOnce = keepLast(mergeBuses);
  return {
    trips: () => reading((feed) => feed.trips(), tripsOnce),
    buses: () => reading((feed) => feed.buses(), busesOnce),
  };
}

/** Gives the same object again while the feeds are the same objects, because the planner caches its days by the feed they came from. */
function keepLast<T>(merge: (feeds: readonly T[]) => T): (feeds: readonly T[]) => T {
  let last: { readonly feeds: readonly T[]; readonly merged: T } | null = null;
  return (feeds) => {
    if (last?.feeds.length !== feeds.length || last.feeds.some((feed, i) => feed !== feeds[i])) last = { feeds, merged: merge(feeds) };
    return last.merged;
  };
}

function mergeTrips(feeds: readonly LiveTrips[]): LiveTrips {
  const byDate = new Map<number, Map<string, LiveTrip>>();
  for (const feed of feeds) {
    for (const [date, trips] of feed.byDate) {
      const bucket = byDate.get(date) ?? new Map();
      byDate.set(date, bucket);
      for (const [id, trip] of trips) {
        bucket.set(id, trip.kind === 'running' ? { ...trip, feedAt: trip.feedAt ?? feed.at } : trip);
      }
    }
  }
  return { at: Math.min(...feeds.map((feed) => feed.at)), byDate, extras: feeds.flatMap((feed) => feed.extras) };
}

function mergeBuses(feeds: readonly LiveBuses[]): LiveBuses {
  return {
    at: Math.min(...feeds.map((feed) => feed.at)),
    buses: feeds.flatMap((feed) => feed.buses.map((bus) => ({ ...bus, feedAt: bus.feedAt ?? feed.at }))),
  };
}
