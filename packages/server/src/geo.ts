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
