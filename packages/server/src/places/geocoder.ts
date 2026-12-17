import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import type { FetchJson, Language } from '../traffic/feeds.ts';

export const PHOTON_URL = 'https://photon.komoot.io/api';
export const OTTAWA_CENTER = { lat: 45.4215, lon: -75.6972 } as const;
export const OTTAWA_BBOX = { minLon: -76.36, minLat: 44.96, maxLon: -75.24, maxLat: 45.54 } as const;

const CACHE_TTL_MS = 5 * 60_000;
const MAX_CACHE_ENTRIES = 100;
export const NOISY_OSM_VALUES = new Set([
  'bus_stop',
  'platform',
  'stop_position',
  'footway',
  'steps',
  'corridor',
  'cycleway',
  'path',
  'service',
  'track',
]);

export type GeocodedPlace = {
  readonly name: string;
  readonly address: string | null;
  readonly latitude: number;
  readonly longitude: number;
};

export type PlaceSearch = {
  search(query: string, options: { language: Language; limit: number }): Promise<readonly GeocodedPlace[]>;
};

export const fetchPlaceJson: FetchJson = async (url) => {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(10_000),
    headers: { accept: 'application/json', 'user-agent': 'ottawamcp/0.1.0' },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

const optionalText = z
  .string()
  .nullish()
  .transform((value) => (value?.trim() ? value.trim() : null));

const RawFeature = z.object({
  geometry: z.object({
    type: z.literal('Point'),
    coordinates: z.tuple([z.number().finite(), z.number().finite()]),
  }),
  properties: z.object({
    name: optionalText,
    housenumber: optionalText,
    street: optionalText,
    locality: optionalText,
    district: optionalText,
    city: optionalText,
    state: optionalText,
    postcode: optionalText,
    osm_key: optionalText,
    osm_value: optionalText,
  }),
});

const RawPhotonResponse = z.object({ features: z.array(z.unknown()) });

export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function insideOttawaBbox(lat: number, lon: number): boolean {
  return (
    lon >= OTTAWA_BBOX.minLon &&
    lon <= OTTAWA_BBOX.maxLon &&
    lat >= OTTAWA_BBOX.minLat &&
    lat <= OTTAWA_BBOX.maxLat
  );
}

export function roundCoord(value: number): number {
  return Number(value.toFixed(5));
}

/** Parses and filters Photon GeoJSON features into clean, deduplicated Ottawa-Gatineau places. */
export function parsePhotonResults(json: unknown, limit: number): GeocodedPlace[] {
  const collection = RawPhotonResponse.parse(json);
  const places: GeocodedPlace[] = [];
  const seen = new Set<string>();

  for (const item of collection.features) {
    const parsed = RawFeature.safeParse(item);
    if (!parsed.success) continue;

    const { geometry, properties } = parsed.data;
    const [lon, lat] = geometry.coordinates;
    if (!insideOttawaBbox(lat, lon)) continue;
    if (properties.osm_key === 'public_transport') continue;
    if (properties.osm_value !== null && NOISY_OSM_VALUES.has(properties.osm_value)) continue;

    const streetAddress = [properties.housenumber, properties.street].filter((part): part is string => part !== null).join(' ').trim() || null;
    const name = properties.name ?? streetAddress ?? properties.postcode;
    if (!name) continue;

    const area = properties.district ?? properties.locality;
    const province = properties.state && normalizeText(properties.state) !== 'ontario' ? properties.state : null;
    const rawParts = [streetAddress, area, properties.city, province];
    const addressParts: string[] = [];
    const seenParts = new Set<string>([normalizeText(name)]);
    for (const part of rawParts) {
      if (!part) continue;
      const key = normalizeText(part);
      if (seenParts.has(key)) continue;
      seenParts.add(key);
      addressParts.push(part);
    }
    const address = addressParts.length > 0 ? addressParts.join(', ') : null;

    const dedupeKey = `${normalizeText(name)}|${normalizeText(streetAddress ?? address ?? '')}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    places.push({
      name,
      address,
      latitude: roundCoord(lat),
      longitude: roundCoord(lon),
    });
    if (places.length >= limit) break;
  }

  return places;
}

/** Searches Ottawa-Gatineau addresses and landmarks via Komoot Photon, with a short-lived LRU cache. */
export function createPhotonPlaceSearch(
  fetchUrl: FetchJson = fetchPlaceJson,
  clock: () => number = Date.now,
): PlaceSearch {
  const cache = new Map<string, { at: number; value: Promise<readonly GeocodedPlace[]> }>();
  const bbox = `${OTTAWA_BBOX.minLon},${OTTAWA_BBOX.minLat},${OTTAWA_BBOX.maxLon},${OTTAWA_BBOX.maxLat}`;

  return {
    search(query, { language, limit }) {
      const normalized = normalizeText(query);
      const cacheKey = `${language}:${limit}:${normalized}`;
      const hit = cache.get(cacheKey);
      if (hit && clock() - hit.at < CACHE_TTL_MS) {
        cache.delete(cacheKey);
        cache.set(cacheKey, hit);
        return hit.value;
      }
      if (hit) cache.delete(cacheKey);

      const fetchLimit = Math.min(Math.max(limit * 3, 10), 25);
      const params = new URLSearchParams({
        q: query.trim(),
        lat: String(OTTAWA_CENTER.lat),
        lon: String(OTTAWA_CENTER.lon),
        bbox,
        limit: String(fetchLimit),
        lang: language,
      });

      const value = (async (): Promise<readonly GeocodedPlace[]> => {
        let json: unknown;
        try {
          json = await fetchUrl(`${PHOTON_URL}?${params.toString()}`);
        } catch (error) {
          throw new ToolError('UPSTREAM_UNAVAILABLE', `Place search service did not answer (${String(error)}).`);
        }
        try {
          return parsePhotonResults(json, limit);
        } catch {
          throw new ToolError('UPSTREAM_UNAVAILABLE', 'Place search service returned data in an unexpected shape.');
        }
      })();

      const entry = { at: clock(), value };
      cache.set(cacheKey, entry);
      if (cache.size > MAX_CACHE_ENTRIES) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      value.catch(() => {
        if (cache.get(cacheKey) === entry) cache.delete(cacheKey);
      });
      return value;
    },
  };
}
