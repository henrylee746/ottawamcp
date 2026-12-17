import { cached } from '../cached.ts';
import { type LiveTrips, readTripUpdates } from './trip-updates.ts';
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

/** One copy of each feed, shared by every request and fetched at most twice a minute. Failures are kept as long, so an outage slows few requests. */
export function createLiveFeed(apiKey: string | undefined, fetchFeed: FetchLive = fetchLive, clock: () => number = Date.now): LiveFeed {
  function reader<T extends { readonly at: number }>(kind: keyof typeof PATHS, parse: (bytes: Uint8Array) => T): () => Promise<LiveReading<T>> {
    if (!apiKey) return async () => ({ status: 'unavailable', reason: 'No OC Transpo API key is set up on this server.' });
    return cached(TTL_MS, clock, async (): Promise<LiveReading<T>> => {
      try {
        const feed = parse(await fetchFeed(kind, apiKey));
        if (clock() / 1000 - feed.at > MAX_AGE_SECONDS) {
          return { status: 'unavailable', reason: `OC Transpo has not updated its live feed since ${new Date(feed.at * 1000).toISOString()}.` };
        }
        return { status: 'checked', feed };
      } catch (error) {
        console.error(`ottawamcp live ${kind} feed failed:`, error);
        return { status: 'unavailable', reason: 'OC Transpo’s live feed did not answer.' };
      }
    });
  }
  return { trips: reader('trips', readTripUpdates), buses: reader('buses', readVehicles) };
}
