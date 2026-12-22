import { cached } from '../cached.ts';
import { ToolError } from '../errors.ts';
import type { ParkAndCycleLot } from '../park-and-cycle.ts';
import { parseRoadEvents, type RoadEventFeed } from './events.ts';
import { parseWinterPage, WINTER_PAGE_URL } from './ncc-winter-page.ts';
import { PARK_AND_CYCLE_URL, parseParkAndCycle } from './park-and-cycle.ts';
import { type ParkAndRideFeed, parseParkAndRides } from './park-and-ride.ts';

export type Language = 'en' | 'fr';

export type TrafficFeeds = {
  roadEvents(language: Language): Promise<RoadEventFeed>;
  parkAndRides(): Promise<ParkAndRideFeed>;
  parkAndCycle(): Promise<readonly ParkAndCycleLot[]>;
};

export type FetchJson = (url: string) => Promise<unknown>;
export type FetchText = (url: string) => Promise<string>;

const BASE = 'https://traffic.ottawa.ca/map/service';
const EVENTS_TTL_MS = 60_000;
const LOTS_TTL_MS = 60 * 60_000;

export const fetchJson: FetchJson = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};

const fetchText: FetchText = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
};

export function createTrafficFeeds(fetchUrl: FetchJson, clock: () => number = Date.now, fetchPage: FetchText = fetchText): TrafficFeeds {
  const load = async <T>(url: string, parse: (json: unknown) => T | Promise<T>, service = 'City of Ottawa traffic service'): Promise<T> => {
    let json: unknown;
    try {
      json = await fetchUrl(url);
    } catch (error) {
      throw new ToolError('UPSTREAM_UNAVAILABLE', `${service} did not answer (${String(error)}).`);
    }
    try {
      return await parse(json);
    } catch {
      throw new ToolError('UPSTREAM_UNAVAILABLE', `${service} returned data in an unexpected shape.`);
    }
  };
  const events = {
    en: cached(EVENTS_TTL_MS, clock, () => load(`${BASE}/events?accept-language=en`, parseRoadEvents)),
    fr: cached(EVENTS_TTL_MS, clock, () => load(`${BASE}/events?accept-language=fr`, parseRoadEvents)),
  };
  const lots = cached(LOTS_TTL_MS, clock, () => load(`${BASE}/park_and_ride`, parseParkAndRides));
  let lastCycleLots: readonly ParkAndCycleLot[] | null = null;
  const loadCycleLots = () => {
    const winterPage = fetchPage(WINTER_PAGE_URL)
      .then(parseWinterPage)
      .catch((error: unknown) => {
        console.error('ottawamcp NCC winter parking page failed, so the lot data alone sets the season:', error);
        return null;
      });
    return load(
      PARK_AND_CYCLE_URL,
      async (json) => {
        const lots = parseParkAndCycle(json, await winterPage);
        if (lots.length === 0) throw new Error('no usable lots');
        return lots;
      },
      'NCC parking data service',
    );
  };
  const cycleLots = cached(LOTS_TTL_MS, clock, async () => {
    try {
      return (lastCycleLots = await loadCycleLots());
    } catch (error) {
      if (lastCycleLots === null) throw error;
      console.error('ottawamcp NCC lots could not be refreshed, so the last ones read are kept:', error);
      return lastCycleLots;
    }
  });
  return {
    roadEvents: (language) => events[language](),
    parkAndRides: lots,
    parkAndCycle: cycleLots,
  };
}
