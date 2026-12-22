import { distanceMeters, type LatLon } from '../geo.ts';
import { DEFAULT_WALK_LIMITS, RULES, type WalkLimits } from './rules.ts';
import { createBiking, estimatedRoute, type Route, type Walk, type Walking } from './walking.ts';

export type Pattern = {
  readonly id: number;
  readonly stops: Int32Array;
  /** The timetable's own number for each stop, which live data refers to. */
  readonly sequence: Int32Array;
  readonly canBoard: Uint8Array;
  readonly canAlight: Uint8Array;
};

/** A walk (or bike leg) between some point and `stop`. */
export type StopWalk = Walk & { readonly stop: number };

/** `code` is shared by the platforms of one station. */
export type StopPlace = { readonly location: LatLon; readonly code: string | null };

/** One end of a walk or bike leg: a stop, or every point of a place. */
export type WalkEnd = number | readonly LatLon[];

/** Where stops are and how far apart, for riders who walk or bike as far as `limits`. Holds for the whole feed; `ServiceDay` adds the trips. */
export type Network = {
  /** One more than the highest stop id, so stop ids index arrays of this length. */
  readonly stopIdLimit: number;
  readonly patterns: ReadonlyMap<number, Pattern>;
  readonly limits: WalkLimits;
  readonly accessMode: 'walk' | 'bike';
  /** The same network for riders who walk as far as `limits`. */
  walkingUpTo(limits: WalkLimits): Network;
  /** The same network for riders who bike to and from stops (walking on transfers). */
  biking(): Network;
  /** Stops with service within reach of any of `points`, each with its shortest access leg. */
  stopsNear(points: readonly LatLon[]): StopWalk[];
  /** Stops reachable from `stop` when changing vehicles (always walking), itself included at no distance. */
  changesAt(stop: number): readonly StopWalk[];
  /** The direct walk or bike ride from one place to another, or null when they are too far apart for that. */
  directWalk(from: readonly LatLon[], to: readonly LatLon[]): Route | null;
  /** The way walked or biked between the ends of a leg, in that direction. */
  walkPath(from: WalkEnd, to: WalkEnd): LatLon[];
};

export function buildNetwork(
  stops: ReadonlyMap<number, StopPlace>,
  patterns: ReadonlyMap<number, Pattern>,
  walking: Walking,
  biking: Walking = createBiking(null),
): Network {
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

  function shortest(accessRouter: Walking, from: readonly LatLon[], to: readonly LatLon[], straightLimit: number): Route | null {
    const routeTo = accessRouter.from(from, straightLimit);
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
  // Riders' own limits are too varied to keep them all, but one rider often asks again with the same limits.
  let lastCustom: Network | null = null;
  const standard = createView(DEFAULT_WALK_LIMITS, 'walk');
  const bikeView = createView({ access: RULES.bikeAccessRadius, change: RULES.changeRadius }, 'bike');
  return standard;

  function createView(limits: WalkLimits, accessMode: 'walk' | 'bike'): Network {
    const { access, change } = limits;
    const accessRouter = accessMode === 'bike' ? biking : walking;
    const directLimit = accessMode === 'bike' ? RULES.bikeOnlyRadius : RULES.walkOnlyRadius;
    const lockSeconds = accessMode === 'bike' ? RULES.bikeLockSeconds : 0;
    const changes = new Map<number, readonly StopWalk[]>();
    return {
      stopIdLimit,
      patterns,
      limits,
      accessMode,
      walkingUpTo(next) {
        const known = [standard, lastCustom].find((view) => view?.limits.access === next.access && view.limits.change === next.change);
        return known ?? (lastCustom = createView(next, 'walk'));
      },
      biking: () => bikeView,
      stopsNear(points) {
        const near = new Map(points.flatMap((point) => within(point, access)).map(({ stop, point }) => [stop, point]));
        const routeTo = accessRouter.from(points, access);
        return [...near].flatMap(([stop, point]) => {
          const route = routeTo(point);
          return route ? [{ stop, ...route.walk, seconds: route.walk.seconds + (route.walk.metres > 0 ? lockSeconds : 0) }] : [];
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
      directWalk: (from, to) => shortest(accessRouter, from, to, directLimit),
      walkPath(from, to) {
        const isChange = typeof from === 'number' && typeof to === 'number';
        const route = isChange
          ? changeRoute(walking.from([placeOf(from).location], change), placeOf(from), placeOf(to))
          : // The search may have measured this leg the other way round, which can round differently.
            shortest(accessRouter, pointsOf(from), pointsOf(to), Math.max(access, directLimit) + 1);
        if (!route) throw new Error('asked for the way of a walk that the search cannot have used');
        return route.path();
      },
    };
  }
}
