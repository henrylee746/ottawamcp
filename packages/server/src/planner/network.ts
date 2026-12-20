import { distanceMeters, type LatLon } from '../geo.ts';
import { DEFAULT_WALK_LIMITS, RULES, type WalkLimits } from './rules.ts';
import { estimatedRoute, type Route, type Walk, type Walking } from './walking.ts';

export type Pattern = {
  readonly id: number;
  readonly stops: Int32Array;
  /** The timetable's own number for each stop, which live data refers to. */
  readonly sequence: Int32Array;
  readonly canBoard: Uint8Array;
  readonly canAlight: Uint8Array;
};

/** A walk between some point and `stop`. */
export type StopWalk = Walk & { readonly stop: number };

/** `code` is shared by the platforms of one station. */
export type StopPlace = { readonly location: LatLon; readonly code: string | null };

/** One end of a walk: a stop, or every point of a place. */
export type WalkEnd = number | readonly LatLon[];

/** Where stops are and how far apart, for riders who walk as far as `limits`. Holds for the whole feed; `ServiceDay` adds the trips. */
export type Network = {
  /** One more than the highest stop id, so stop ids index arrays of this length. */
  readonly stopIdLimit: number;
  readonly patterns: ReadonlyMap<number, Pattern>;
  readonly limits: WalkLimits;
  /** The same network for riders who walk as far as `limits`. */
  walkingUpTo(limits: WalkLimits): Network;
  /** Stops with service within reach of any of `points`, each with its shortest walk. */
  stopsNear(points: readonly LatLon[]): StopWalk[];
  /** Stops reachable from `stop` when changing vehicles, itself included at no distance. */
  changesAt(stop: number): readonly StopWalk[];
  /** The walk from one place to another, or null when they are too far apart for that. */
  directWalk(from: readonly LatLon[], to: readonly LatLon[]): Route | null;
  /** The way walked between the ends of a leg, in that direction. */
  walkPath(from: WalkEnd, to: WalkEnd): LatLon[];
};

export function buildNetwork(stops: ReadonlyMap<number, StopPlace>, patterns: ReadonlyMap<number, Pattern>, walking: Walking): Network {
  const served = new Set<number>();
  for (const pattern of patterns.values()) for (const stop of pattern.stops) served.add(stop);
  const byLatitude = [...served]
    .flatMap((stop) => {
      const point = stops.get(stop)?.location;
      return point ? [{ stop, point }] : [];
    })
    .sort((a, b) => a.point.lat - b.point.lat);

  function within(center: LatLon, radius: number): { stop: number; point: LatLon }[] {
    const latitudeSpan = radius / 111_000;
    let low = 0;
    let high = byLatitude.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (byLatitude[middle]!.point.lat < center.lat - latitudeSpan) low = middle + 1;
      else high = middle;
    }
    const found: { stop: number; point: LatLon }[] = [];
    for (let i = low; i < byLatitude.length; i++) {
      const { stop, point } = byLatitude[i]!;
      if (point.lat > center.lat + latitudeSpan) break;
      if (distanceMeters(center, point) <= radius) found.push({ stop, point });
    }
    return found;
  }

  /** Between platforms of one station the map often lacks a crossing, so a longer way than the estimate is not believed. */
  function changeRoute(routeTo: (to: LatLon) => Route | null, from: StopPlace, to: StopPlace): Route | null {
    const route = routeTo(to.location);
    if (from.code === null || from.code !== to.code) return route;
    const estimate = estimatedRoute([from.location], to.location);
    return route && route.walk.metres <= estimate.walk.metres ? route : estimate;
  }

  function shortest(from: readonly LatLon[], to: readonly LatLon[], straightLimit: number): Route | null {
    const routeTo = walking.from(from, straightLimit);
    const routes = to.filter((b) => from.some((a) => distanceMeters(a, b) <= straightLimit)).flatMap((point) => routeTo(point) ?? []);
    return routes.length === 0 ? null : routes.reduce((best, next) => (next.walk.metres < best.walk.metres ? next : best));
  }

  const placeOf = (stop: number): StopPlace => {
    const place = stops.get(stop);
    if (!place) throw new Error(`unknown stop ${stop}`);
    return place;
  };

  const pointsOf = (end: WalkEnd): readonly LatLon[] => (typeof end === 'number' ? [placeOf(end).location] : end);

  let maxStopId = 0;
  for (const id of stops.keys()) if (id > maxStopId) maxStopId = id;
  const stopIdLimit = maxStopId + 1;
  // Only the default is kept: riders' own limits are too varied to be worth caching.
  const standard = walkingUpTo(DEFAULT_WALK_LIMITS);
  return standard;

  function walkingUpTo(limits: WalkLimits): Network {
    const { access, change } = limits;
    const changes = new Map<number, readonly StopWalk[]>();
    return {
      stopIdLimit,
      patterns,
      limits,
      walkingUpTo: (next) => (next.access === standard.limits.access && next.change === standard.limits.change ? standard : walkingUpTo(next)),
      stopsNear(points) {
        const near = new Map(points.flatMap((point) => within(point, access)).map(({ stop, point }) => [stop, point]));
        const routeTo = walking.from(points, access);
        return [...near].flatMap(([stop, point]) => {
          const route = routeTo(point);
          return route ? [{ stop, ...route.walk }] : [];
        });
      },
      changesAt(stop) {
        let found = changes.get(stop);
        if (!found) {
          const from = placeOf(stop);
          const routeTo = walking.from([from.location], change);
          found = within(from.location, change).flatMap(({ stop: to }) => {
            const route = changeRoute(routeTo, from, placeOf(to));
            return route ? [{ stop: to, ...route.walk }] : [];
          });
          changes.set(stop, found);
        }
        return found;
      },
      directWalk: (from, to) => shortest(from, to, RULES.walkOnlyRadius),
      walkPath(from, to) {
        const route =
          typeof from === 'number' && typeof to === 'number'
            ? changeRoute(walking.from([placeOf(from).location], change), placeOf(from), placeOf(to))
            : // The search may have measured this walk the other way round, which can round differently.
              shortest(pointsOf(from), pointsOf(to), access + 1);
        if (!route) throw new Error('asked for the way of a walk that the search cannot have used');
        return route.path();
      },
    };
  }
}
