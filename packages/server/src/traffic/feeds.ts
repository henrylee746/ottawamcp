import { ToolError } from '../errors.ts';
import { parseRoadEvents, type RoadEventFeed } from './events.ts';
import { type ParkAndRideFeed, parseParkAndRides } from './park-and-ride.ts';

export type Language = 'en' | 'fr';

export type TrafficFeeds = {
  roadEvents(language: Language): Promise<RoadEventFeed>;
  parkAndRides(): Promise<ParkAndRideFeed>;
};

export type FetchJson = (url: string) => Promise<unknown>;

const BASE = 'https://traffic.ottawa.ca/map/service';
const EVENTS_TTL_MS = 60_000;
const PARK_AND_RIDE_TTL_MS = 60 * 60_000;

export const fetchJson: FetchJson = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

/** Wraps a loader so its result is reused for `ttlMs`. A failed load is not cached. */
function cached<T>(ttlMs: number, clock: () => number, load: () => Promise<T>): () => Promise<T> {
  let entry: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (entry && clock() - entry.at < ttlMs) return entry.value;
    const value = load();
    const current = { at: clock(), value };
    entry = current;
    value.catch(() => {
      if (entry === current) entry = null;
    });
    return value;
  };
}

export function createTrafficFeeds(fetchUrl: FetchJson, clock: () => number = Date.now): TrafficFeeds {
  const load = async <T>(url: string, parse: (json: unknown) => T): Promise<T> => {
    let json: unknown;
    try {
      json = await fetchUrl(url);
    } catch (error) {
      throw new ToolError('UPSTREAM_UNAVAILABLE', `City of Ottawa traffic service did not answer (${String(error)}).`);
    }
    try {
      return parse(json);
    } catch {
      throw new ToolError('UPSTREAM_UNAVAILABLE', 'City of Ottawa traffic service returned data in an unexpected shape.');
    }
  };
  const events = {
    en: cached(EVENTS_TTL_MS, clock, () => load(`${BASE}/events?accept-language=en`, parseRoadEvents)),
    fr: cached(EVENTS_TTL_MS, clock, () => load(`${BASE}/events?accept-language=fr`, parseRoadEvents)),
  };
  const lots = cached(PARK_AND_RIDE_TTL_MS, clock, () => load(`${BASE}/park_and_ride`, parseParkAndRides));
  return {
    roadEvents: (language) => events[language](),
    parkAndRides: lots,
  };
}
