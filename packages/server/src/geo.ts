export type LatLon = { readonly lat: number; readonly lon: number };

const EARTH_RADIUS_M = 6_371_008.8;

export function distanceMeters(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/** Measures around `center` as if the ground were flat, which holds at city scale. */
export function flatAround(center: LatLon) {
  const metresPerDegree = (EARTH_RADIUS_M * Math.PI) / 180;
  const lonScale = metresPerDegree * Math.cos((center.lat * Math.PI) / 180);
  return {
    /** Distance from `center` to the segment, and how far along it (0 to 1) the closest point is. */
    toSegment(a: LatLon, b: LatLon): { distance: number; share: number } {
      const ax = (a.lon - center.lon) * lonScale;
      const ay = (a.lat - center.lat) * metresPerDegree;
      const dx = (b.lon - a.lon) * lonScale;
      const dy = (b.lat - a.lat) * metresPerDegree;
      const lengthSquared = dx * dx + dy * dy;
      const share = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / lengthSquared));
      return { distance: Math.hypot(ax + share * dx, ay + share * dy), share };
    },
  };
}

export function distanceToPath(point: LatLon, path: readonly LatLon[]): number {
  const flat = flatAround(point);
  return Math.min(...path.map((b, i) => flat.toSegment(path[i - 1] ?? b, b).distance));
}

/** Nearest point of `line` to `from`, and the distance in metres. Null when `line` is empty. */
export function closestOnLine(from: LatLon, line: readonly LatLon[]): { point: LatLon; distance: number } | null {
  if (line.length === 0) return null;
  const flat = flatAround(from);
  let best: { point: LatLon; distance: number } | null = null;
  for (let i = 0; i < line.length; i++) {
    const start = line[i - 1] ?? line[i]!;
    const end = line[i]!;
    const { distance, share } = flat.toSegment(start, end);
    if (best !== null && distance >= best.distance) continue;
    const point =
      share === 0 ? start : share === 1 ? end : { lat: start.lat + share * (end.lat - start.lat), lon: start.lon + share * (end.lon - start.lon) };
    best = { point, distance };
  }
  return best;
}

function turns(a: LatLon, b: LatLon, c: LatLon): number {
  return (b.lon - a.lon) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lon - a.lon);
}

function segmentsCross(a: LatLon, b: LatLon, c: LatLon, d: LatLon): boolean {
  return turns(a, b, c) * turns(a, b, d) < 0 && turns(c, d, a) * turns(c, d, b) < 0;
}

/** Shortest distance in metres between two polylines. Infinity when either has no points. */
export function distanceBetweenLines(a: readonly LatLon[], b: readonly LatLon[]): number {
  if (a.length === 0 || b.length === 0) return Number.POSITIVE_INFINITY;
  let best = Number.POSITIVE_INFINITY;
  for (const point of a) best = Math.min(best, distanceToPath(point, b));
  for (const point of b) best = Math.min(best, distanceToPath(point, a));
  if (best === 0) return 0;
  // Endpoints miss a crossing that falls between them.
  for (let i = 1; i < a.length; i++) {
    for (let j = 1; j < b.length; j++) {
      if (segmentsCross(a[i - 1]!, a[i]!, b[j - 1]!, b[j]!)) return 0;
    }
  }
  return best;
}

/** The part of `path` between two distances along it, in metres. */
export function slicePath(path: readonly LatLon[], from: number, to: number): LatLon[] {
  const lengths = [0];
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1]! + distanceMeters(path[i - 1]!, path[i]!));
  const at = (distance: number): LatLon => {
    const next = lengths.findIndex((length) => length >= distance);
    if (next === -1) return path.at(-1)!;
    if (next === 0) return path[0]!;
    const a = path[next - 1]!;
    const b = path[next]!;
    const share = (distance - lengths[next - 1]!) / (lengths[next]! - lengths[next - 1]!);
    return { lat: a.lat + share * (b.lat - a.lat), lon: a.lon + share * (b.lon - a.lon) };
  };
  return [at(from), ...path.filter((_, i) => lengths[i]! > from && lengths[i]! < to), at(to)];
}
