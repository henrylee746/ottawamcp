import { distanceMeters, type LatLon } from '../geo.ts';
import type { Joint, Reach, Streets } from '../streets/streets.ts';
import { RULES } from './rules.ts';

/** `estimated` walks come from the straight-line distance, the others follow mapped streets. */
export type Walk = { readonly metres: number; readonly seconds: number; readonly estimated: boolean };
export type Route = { readonly walk: Walk; path(): LatLon[] };

export type Walking = {
  /**
   * Finds walks that start at any of `from`. The function returned gives the shortest one to a place at
   * most `straightLimit` metres away in a straight line, or null when the streets make it too long.
   */
  from(from: readonly LatLon[], straightLimit: number): (to: LatLon) => Route | null;
};

export type AccessOptions = {
  readonly speedMps: number;
  readonly detourFactor: number;
};

const WALK_ACCESS: AccessOptions = { speedMps: RULES.walkMetresPerSecond, detourFactor: RULES.walkDetourFactor };
const BIKE_ACCESS: AccessOptions = { speedMps: RULES.bikeMetresPerSecond, detourFactor: RULES.bikeDetourFactor };

export function estimatedRoute(from: readonly LatLon[], to: LatLon, options: AccessOptions = WALK_ACCESS): Route {
  const { start, straight } = nearest(from, to);
  return { walk: accessOf(straight * options.detourFactor, true, options.speedMps), path: () => [start, to] };
}

export function createWalking(streets: Streets | null): Walking {
  return createAccess(streets, WALK_ACCESS);
}

export function createBiking(streets: Streets | null): Walking {
  return createAccess(streets, BIKE_ACCESS);
}

function createAccess(streets: Streets | null, options: AccessOptions): Walking {
  // Stops keep the same location object, so each is matched to the streets once.
  const joints = new WeakMap<LatLon, Joint | null>();
  const join = (place: LatLon): Joint | null => {
    let joint = joints.get(place);
    if (joint === undefined) joints.set(place, (joint = streets?.join(place) ?? null));
    return joint;
  };

  return {
    from(from, straightLimit) {
      const starts = from.flatMap((place) => join(place) ?? []);
      let reach: Reach | null = null;
      return (to) => {
        const end = join(to);
        if (!streets || !end || starts.length === 0) return estimatedRoute(from, to, options);
        const { start, straight } = nearest(from, to);
        // Nearer to each other than to the street, so nobody would go to the street and back.
        if (straight <= Math.min(join(start)?.offset ?? 0, end.offset)) {
          return { walk: accessOf(straight, false, options.speedMps), path: () => [start, to] };
        }
        reach ??= streets.walksFrom(starts, straightLimit * RULES.maxDetour);
        const metres = reach.metresTo(end);
        const found = reach;
        return metres === null ? null : { walk: accessOf(metres, false, options.speedMps), path: () => found.pathTo(end) };
      };
    },
  };
}

function accessOf(metres: number, estimated: boolean, speedMps: number): Walk {
  return { metres, seconds: Math.ceil(metres / speedMps), estimated };
}

function nearest(from: readonly LatLon[], to: LatLon): { start: LatLon; straight: number } {
  return from.map((start) => ({ start, straight: distanceMeters(start, to) })).reduce((a, b) => (b.straight < a.straight ? b : a));
}
