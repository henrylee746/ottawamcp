import { createHash } from 'node:crypto';
import type { StoKeys } from './api-key.ts';
import { gtfsDateAt, type TripDescriptor } from './feed-message.ts';
import { cachedLiveReading, type LiveFeed, MAX_AGE_SECONDS } from './live-feed.ts';
import { stillBuses } from './still-buses.ts';
import { type ExtraTrip, type LiveTrip, type LiveTrips, readTripUpdates } from './trip-updates.ts';
import { type LiveBuses, readVehicles } from './vehicles.ts';

const HOST = 'https://gtfs.sto.ca/download.php';
const FILES = { trips: 'trip', buses: 'vehicule' } as const;
/**
 * STO publishes vehicle positions about every 32 seconds, so caching buses for 15 seconds avoids missing cycles.
 * Trips stay at 30 seconds, keeping worst-case usage at 60 requests per 10 minutes (half of STO's 120 cap).
 */
const BUS_TTL_MS = 15_000;
/** The timetable stores STO trip ids with this prefix so they cannot collide with OC Transpo's. */
const TRIP_PREFIX = 'sto:';

export type StoFile = (typeof FILES)[keyof typeof FILES];
export type StoFetch = (file: StoFile) => Promise<Uint8Array>;

/**
 * The request STO's key documentation specifies. The private key is only the prefix of the hash. `stream` is omitted,
 * so the trip file is the standard GTFS-realtime one.
 */
export function stoRequestUrl(file: StoFile, publicKey: string, privateKey: string, now: Date): string {
  const stamp = `${now.toISOString().slice(0, 16).replace(/[-:]/g, '')}Z`;
  const hash = createHash('sha256').update(`${privateKey}${stamp}`).digest('hex').toUpperCase();
  const params = new URLSearchParams({ hash, file, key: publicKey.toUpperCase() });
  return `${HOST}?${params}`;
}

const fetchSto: StoFetch = async (file) => {
  throw new Error(`STO fetch for ${file} was called without keys`);
};

function download(keys: StoKeys, clock: () => number): StoFetch {
  return async (file) => {
    const response = await fetch(stoRequestUrl(file, keys.publicKey, keys.privateKey, new Date(clock())), {
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return new Uint8Array(await response.arrayBuffer());
  };
}

/** STO's trip ids are stored with a prefix. Stop ids are not. */
function prefixTrips(feed: LiveTrips): LiveTrips {
  const byDate = new Map<number, Map<string, LiveTrip>>();
  for (const [date, trips] of feed.byDate) {
    const bucket = new Map<string, LiveTrip>();
    for (const [id, trip] of trips) bucket.set(TRIP_PREFIX + id, trip);
    byDate.set(date, bucket);
  }
  const extras: ExtraTrip[] = feed.extras.map((extra) => ({ ...extra, trip: prefixDescriptor(extra.trip) }));
  return { at: feed.at, byDate, extras };
}

function prefixBuses(feed: LiveBuses): LiveBuses {
  return {
    at: feed.at,
    buses: feed.buses.map((bus) => ({ ...bus, trip: prefixDescriptor(bus.trip) })),
  };
}

function prefixDescriptor(trip: TripDescriptor): TripDescriptor {
  return trip.id.startsWith(TRIP_PREFIX) ? trip : { ...trip, id: TRIP_PREFIX + trip.id };
}

/**
 * One copy of each STO feed, shared by every request: trips are cached for 30 seconds and buses for 15 seconds.
 * Pass `fetchFeed` in tests. Without keys and without it, every read is unavailable.
 */
export function createStoLiveFeed(keys: StoKeys | undefined, fetchFeed?: StoFetch, clock: () => number = Date.now): LiveFeed {
  const load = fetchFeed ?? (keys ? download(keys, clock) : fetchSto);
  const absent = keys || fetchFeed ? null : 'No STO API key is set up on this server.';
  const still = stillBuses(MAX_AGE_SECONDS);
  return {
    trips: cachedLiveReading('STO', absent, () => load(FILES.trips).then((bytes) => readTripUpdates(bytes, { allowUndated: true, defaultDate: gtfsDateAt })).then(prefixTrips), clock),
    buses: cachedLiveReading('STO', absent, () => load(FILES.buses).then(readVehicles).then(prefixBuses).then(still), clock, BUS_TTL_MS),
  };
}
