import { distanceMeters, type LatLon } from '../geo.ts';
import { estimateWalk, RULES, type WalkEstimate } from './rules.ts';

export type Pattern = {
  readonly id: number;
  readonly stops: Int32Array;
  readonly canBoard: Uint8Array;
  readonly canAlight: Uint8Array;
};

/** A walk between some point and `stop`. */
export type StopWalk = WalkEstimate & { readonly stop: number };

/** Where stops are and how far apart. Holds for the whole feed; `ServiceDay` adds the trips. */
export type Network = {
  /** One more than the highest stop id, so stop ids index arrays of this length. */
  readonly stopIdLimit: number;
  readonly patterns: ReadonlyMap<number, Pattern>;
  /** Stops with service within reach of any of `points`, each with its shortest walk. */
  stopsNear(points: readonly LatLon[]): StopWalk[];
  /** Stops reachable from `stop` when changing vehicles, itself included at no distance. */
  changesAt(stop: number): readonly StopWalk[];
};

export function buildNetwork(stopPoints: ReadonlyMap<number, LatLon>, patterns: ReadonlyMap<number, Pattern>): Network {
  const served = new Set<number>();
  for (const pattern of patterns.values()) for (const stop of pattern.stops) served.add(stop);
  const byLatitude = [...served]
    .flatMap((stop) => {
      const point = stopPoints.get(stop);
      return point ? [{ stop, point }] : [];
    })
    .sort((a, b) => a.point.lat - b.point.lat);

  function within(center: LatLon, radius: number): StopWalk[] {
    const latitudeSpan = radius / 111_000;
    let low = 0;
    let high = byLatitude.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (byLatitude[middle]!.point.lat < center.lat - latitudeSpan) low = middle + 1;
      else high = middle;
    }
    const found: StopWalk[] = [];
    for (let i = low; i < byLatitude.length; i++) {
      const { stop, point } = byLatitude[i]!;
      if (point.lat > center.lat + latitudeSpan) break;
      const distance = distanceMeters(center, point);
      if (distance <= radius) found.push({ stop, ...estimateWalk(distance) });
    }
    return found;
  }

  const changes = new Map<number, readonly StopWalk[]>();
  return {
    stopIdLimit: Math.max(0, ...stopPoints.keys()) + 1,
    patterns,
    stopsNear(points) {
      const best = new Map<number, StopWalk>();
      for (const walk of points.flatMap((point) => within(point, RULES.accessRadius))) {
        const known = best.get(walk.stop);
        if (!known || walk.metres < known.metres) best.set(walk.stop, walk);
      }
      return [...best.values()];
    },
    changesAt(stop) {
      let found = changes.get(stop);
      if (!found) {
        const point = stopPoints.get(stop);
        found = point ? within(point, RULES.changeRadius) : [];
        changes.set(stop, found);
      }
      return found;
    },
  };
}
