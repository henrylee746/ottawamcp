import type { Picked } from './place-search.ts';

export const RECENT_KEY = 'ottawamcp-recent-places';
export const MAX_RECENT = 6;

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The browser's storage, or null where it is blocked, as in some private windows. */
export function browserStore(): Store | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const isText = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function isPicked(value: unknown): value is Picked {
  if (typeof value !== 'object' || value === null) return false;
  const item = value as Record<string, unknown>;
  const body = (item['kind'] === 'stop' ? item['stop'] : item['kind'] === 'place' ? item['place'] : null) as Record<string, unknown> | null;
  if (typeof body !== 'object' || body === null) return false;
  if (!isText(body['name']) || !isNumber(body['latitude']) || !isNumber(body['longitude'])) return false;
  if (item['kind'] === 'stop') return isText(body['stop_code']);
  return (body['address'] === null || isText(body['address'])) && (body['name_en'] === undefined || isText(body['name_en'])) && (body['name_fr'] === undefined || isText(body['name_fr']));
}

/** A stop is told apart by its code and a place by where it is, to about a metre. */
export function recentKey(picked: Picked): string {
  return picked.kind === 'stop' ? `stop:${picked.stop.stop_code}` : `${picked.place.latitude.toFixed(5)},${picked.place.longitude.toFixed(5)}`;
}

/** Keeps what the list shows and the planner needs, so that a stored choice does not go stale with the search tools. */
function slim(picked: Picked): Picked {
  if (picked.kind === 'stop') {
    const { stop_code, name, latitude, longitude } = picked.stop;
    return { kind: 'stop', stop: { stop_code, name, latitude, longitude } };
  }
  const { name, address, latitude, longitude, name_en, name_fr } = picked.place;
  return { kind: 'place', place: { name, address, latitude, longitude, ...(name_en !== undefined && { name_en }), ...(name_fr !== undefined && { name_fr }) } };
}

/** `picked` first, without an earlier copy of it, and no more than `MAX_RECENT`. */
export function remember(list: readonly Picked[], picked: Picked): Picked[] {
  const key = recentKey(picked);
  return [slim(picked), ...list.filter((other) => recentKey(other) !== key)].slice(0, MAX_RECENT);
}

export function readRecent(store: Store | null): Picked[] {
  try {
    const stored: unknown = JSON.parse(store?.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter(isPicked).slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

export function writeRecent(store: Store | null, list: readonly Picked[]): void {
  try {
    if (list.length === 0) store?.removeItem(RECENT_KEY);
    else store?.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Storage that is full or blocked only costs the rider their list.
  }
}
