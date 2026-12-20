import type { Place } from './trip-url.ts';

/**
 * Generous bounding box around Ottawa and Gatineau (~30 km cushion outside all OC Transpo and STO stops
 * in [45.130..45.593, -76.043..-75.343]) so surrounding commuter towns stay inside while far-away cities trigger a notice.
 */
export const SERVICE_AREA_BOUNDS = {
  minLat: 44.85,
  maxLat: 45.85,
  minLon: -76.45,
  maxLon: -74.95,
} as const;

export function isOutsideServiceArea(place: Place | null): boolean {
  if (place === null || place.kind === 'stop') return false;
  return (
    place.latitude < SERVICE_AREA_BOUNDS.minLat ||
    place.latitude > SERVICE_AREA_BOUNDS.maxLat ||
    place.longitude < SERVICE_AREA_BOUNDS.minLon ||
    place.longitude > SERVICE_AREA_BOUNDS.maxLon
  );
}

export function hasPointOutsideServiceArea(from: Place | null, to: Place | null): boolean {
  return isOutsideServiceArea(from) || isOutsideServiceArea(to);
}
