import { distanceMeters, type LatLon } from '../geo.ts';
import type { LiveFeed } from './live-feed.ts';
import type { LiveBus, LiveBuses } from './vehicles.ts';

const MOVED_METRES = 50;
const MAX_REPORT_GAP_SECONDS = 180;

type Still = { readonly anchor: LatLon; readonly since: number; readonly last: number };

export function stillBuses(forgetAfterSeconds: number): (feed: LiveBuses) => LiveBuses {
  const seen = new Map<string, Still>();
  return (feed) => {
    const buses = feed.buses.map((bus): LiveBus => {
      const key = `${bus.number || bus.trip.liveId}\0${bus.trip.liveId}`;
      const still = next(seen.get(key), bus);
      seen.set(key, still);
      return { ...bus, stillSince: still.since };
    });
    for (const [key, still] of seen) if (feed.at - still.last > forgetAfterSeconds) seen.delete(key);
    return { ...feed, buses };
  };
}

/**
 * Reads the buses of `feeds` every minute, so that `stillSince` covers the time between visitors. A feed without a key
 * reads nothing. The timer does not keep the process alive.
 */
export function watchBuses(feeds: readonly LiveFeed[]): { stop(): void } {
  const timer = setInterval(() => {
    for (const feed of feeds) void feed.buses();
  }, 60_000);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}

function next(before: Still | undefined, bus: LiveBus): Still {
  const fresh = { anchor: bus.location, since: bus.seenAt, last: bus.seenAt };
  if (!before) return fresh;
  if (bus.seenAt <= before.last) return before;
  const moved = distanceMeters(before.anchor, bus.location) > MOVED_METRES || bus.seenAt - before.last > MAX_REPORT_GAP_SECONDS;
  return moved ? fresh : { ...before, last: bus.seenAt };
}
