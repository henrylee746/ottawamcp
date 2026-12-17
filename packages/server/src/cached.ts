/** Wraps a loader so its result is reused for `ttlMs`. A failed load is not cached. */
export function cached<T>(ttlMs: number, clock: () => number, load: () => Promise<T>): () => Promise<T> {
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
