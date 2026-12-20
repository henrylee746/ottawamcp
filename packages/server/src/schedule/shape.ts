import { distanceMeters, flatAround, type LatLon } from '../geo.ts';

/** Little-endian Int32Array of lat, lon pairs in microdegrees. */
export function encodeShape(points: readonly LatLon[]): Uint8Array {
  const micro = Int32Array.from(points.flatMap(({ lat, lon }) => [Math.round(lat * 1e6), Math.round(lon * 1e6)]));
  return new Uint8Array(micro.buffer);
}

export function decodeShape(bytes: Uint8Array): LatLon[] {
  const micro = new Int32Array(bytes.slice().buffer);
  return Array.from({ length: micro.length / 2 }, (_, i) => ({ lat: micro[2 * i]! / 1e6, lon: micro[2 * i + 1]! / 1e6 }));
}

/**
 * How many metres along `shape` each stop lies. Stops are matched to the shape by position, never
 * going backwards, with the least total squared distance. The feed's own shape_dist_traveled is not
 * used: OC Transpo leaves it at 0 for a quarter of its trips, and it drifts by up to 300 m elsewhere.
 */
export function stopsAlongShape(shape: readonly LatLon[], stops: readonly LatLon[]): number[] {
  const segmentStart = [0];
  for (let i = 1; i < shape.length; i++) segmentStart.push(segmentStart[i - 1]! + distanceMeters(shape[i - 1]!, shape[i]!));
  const segments = shape.length - 1;

  // cost[j]: least total when the latest stop is on segment j. cameFrom[s][j]: the segment of the stop before.
  let cost = new Float64Array(segments);
  const cameFrom: Int32Array[] = [];
  const along: Float64Array[] = [];
  for (const stop of stops) {
    const flat = flatAround(stop);
    const nextCost = new Float64Array(segments);
    const from = new Int32Array(segments);
    const position = new Float64Array(segments);
    let best = 0;
    for (let j = 0; j < segments; j++) {
      if (cost[j]! < cost[best]!) best = j;
      const { distance, share } = flat.toSegment(shape[j]!, shape[j + 1]!);
      nextCost[j] = cost[best]! + distance ** 2;
      from[j] = best;
      position[j] = segmentStart[j]! + share * (segmentStart[j + 1]! - segmentStart[j]!);
    }
    cost = nextCost;
    cameFrom.push(from);
    along.push(position);
  }

  const result: number[] = [];
  let segment = 0;
  for (let j = 1; j < cost.length; j++) if (cost[j]! < cost[segment]!) segment = j;
  for (let s = stops.length - 1; s >= 0; s--) {
    result.push(along[s]![segment]!);
    segment = cameFrom[s]![segment]!;
  }
  return result.reverse();
}
