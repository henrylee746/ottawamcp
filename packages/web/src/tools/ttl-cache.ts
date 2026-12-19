export const RELIABILITY_CACHE_TTL_MS = 5 * 60 * 1000;
export const RELIABILITY_CACHE_MAX_AGE_SECONDS = RELIABILITY_CACHE_TTL_MS / 1000;
export const RELIABILITY_CACHE_CONTROL = `public, max-age=${RELIABILITY_CACHE_MAX_AGE_SECONDS}`;
export const RELIABILITY_CACHE_MAX_ENTRIES = 500;

type Entry<V> = { readonly value: V; readonly at: number };

export type TtlCache<V> = {
  get(key: string, now: number): V | undefined;
  set(key: string, value: V, now: number): void;
  size(): number;
};

/** Bounded in-memory LRU+TTL cache. */
export function createTtlCache<V>(
  maxEntries = RELIABILITY_CACHE_MAX_ENTRIES,
  ttlMs = RELIABILITY_CACHE_TTL_MS,
): TtlCache<V> {
  const entries = new Map<string, Entry<V>>();
  return {
    get(key, now) {
      const hit = entries.get(key);
      if (!hit) return undefined;
      if (now - hit.at >= ttlMs) {
        entries.delete(key);
        return undefined;
      }
      entries.delete(key);
      entries.set(key, hit);
      return hit.value;
    },
    set(key, value, now) {
      entries.delete(key);
      if (entries.size >= maxEntries) {
        for (const [candidate, entry] of entries) {
          if (now - entry.at >= ttlMs) entries.delete(candidate);
        }
        while (entries.size >= maxEntries) {
          const oldest = entries.keys().next().value;
          if (oldest === undefined) break;
          entries.delete(oldest);
        }
      }
      entries.set(key, { value, at: now });
    },
    size: () => entries.size,
  };
}
