import { distanceMeters, type LatLon } from '../geo.ts';
import type { LiveFeed } from './live-feed.ts';
import type { LiveBus, LiveBuses } from './vehicles.ts';

/** A standing bus's GPS wanders up to about 27 m. A bus further than this from where it stopped has moved. */
const MOVED_METRES = 50;
/**
 * Buses report about every 60 seconds. Two reports further apart than this mean nobody read the feed in between, and the
 * bus may have left and come back.
 */
const MAX_GAP_SECONDS = 180;

type Still = { readonly anchor: LatLon; readonly since: number; readonly last: number };

/**
 * Sets `stillSince` on each bus of every reading passed in, from the readings before it. Only GPS times count, so a bus
 * that stops reporting gains no time. A bus not seen for `forgetAfterSeconds` is forgotten.
 */
export function stillBuses(forgetAfterSeconds: number): (feed: LiveBuses) => LiveBuses {
  const seen = new Map<string, Still>();
  return (feed) => {
    const buses = feed.buses.map((bus): LiveBus => {
      const key = `${bus.number || bus.trip.id}\0${bus.trip.id}`;
      const still = next(seen.get(key), bus);
      seen.set(key, still);
      return { ...bus, stillSince: still.since };
    });
    for (const [key, still] of seen) if (feed.at - still.last > forgetAfterSeconds) seen.delete(key);
    return { ...feed, buses };
  };
}

/**
 * Reads the buses of `feeds` every `everyMs`, so that `stillSince` covers the time between visitors. A feed without a key
 * reads nothing. The timer does not keep the process alive.
 */
export function watchBuses(feeds: readonly LiveFeed[], everyMs = 60_000): { stop(): void } {
  const timer = setInterval(() => {
    for (const feed of feeds) void feed.buses();
  }, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}

function next(before: Still | undefined, bus: LiveBus): Still {
  const fresh = { anchor: bus.location, since: bus.seenAt, last: bus.seenAt };
  if (!before) return fresh;
  if (bus.seenAt <= before.last) return before;
  const moved = distanceMeters(before.anchor, bus.location) > MOVED_METRES || bus.seenAt - before.last > MAX_GAP_SECONDS;
  return moved ? fresh : { ...before, last: bus.seenAt };
}
