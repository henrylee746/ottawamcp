import { cached } from '../cached.ts';
import { type LiveTrips, readTripUpdates } from './trip-updates.ts';

export type LiveReading =
  | { readonly status: 'checked'; readonly trips: LiveTrips }
  | { readonly status: 'unavailable'; readonly reason: string };

/** Never rejects: without live data every answer still works from the timetable. */
export type LiveFeed = { read(): Promise<LiveReading> };

export type FetchTripUpdates = (apiKey: string) => Promise<Uint8Array>;

const TRIP_UPDATES_URL = 'https://nextrip-public-api.azure-api.net/octranspo/gtfs-rt-tp/beta/v1/TripUpdates?format=protobuf';
const TTL_MS = 30_000;
const TIMEOUT_MS = 5_000;
/** Older predictions than this say more about the feed than about the buses. */
const MAX_AGE_SECONDS = 5 * 60;

export const fetchTripUpdates: FetchTripUpdates = async (apiKey) => {
  const response = await fetch(TRIP_UPDATES_URL, {
    headers: { 'Ocp-Apim-Subscription-Key': apiKey },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
};

/** One copy of the feed, shared by every request and fetched at most twice a minute. Failures are kept as long, so an outage slows few requests. */
export function createLiveFeed(
  apiKey: string | undefined,
  fetchFeed: FetchTripUpdates = fetchTripUpdates,
  clock: () => number = Date.now,
): LiveFeed {
  if (!apiKey) {
    const reading: LiveReading = { status: 'unavailable', reason: 'No OC Transpo API key is set up on this server.' };
    return { read: async () => reading };
  }
  const read = cached(TTL_MS, clock, async (): Promise<LiveReading> => {
    try {
      const trips = readTripUpdates(await fetchFeed(apiKey));
      if (clock() / 1000 - trips.at > MAX_AGE_SECONDS) {
        return { status: 'unavailable', reason: `OC Transpo has not updated its live feed since ${new Date(trips.at * 1000).toISOString()}.` };
      }
      return { status: 'checked', trips };
    } catch (error) {
      console.error('ottawamcp live feed failed:', error);
      return { status: 'unavailable', reason: 'OC Transpo’s live feed did not answer.' };
    }
  });
  return { read };
}
