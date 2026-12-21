/** Requests a visitor may make in a burst, which then come back at this many per minute. */
export const REQUESTS_PER_MINUTE = 120;
/** Tighter limit for uncached daily CSV exports. */
export const DAILY_EXPORT_REQUESTS_PER_MINUTE = 10;
/** Strict limit for anonymous bug reports to curb spam. */
export const BUG_REPORT_REQUESTS_PER_MINUTE = 3;
const MAX_VISITORS = 10_000;
const MAX_KEY_LENGTH = 128;

export type Bucket = { readonly tokens: number; readonly at: number };

// On globalThis so every Next.js route shares the same buckets even if bundled separately.
declare global {
  var ottawaRateLimitBuckets: Map<string, Map<string, Bucket>> | undefined;
}

function getBuckets(scope: string): Map<string, Bucket> {
  const all = (globalThis.ottawaRateLimitBuckets ??= new Map<string, Map<string, Bucket>>());
  let buckets = all.get(scope);
  if (!buckets) {
    buckets = new Map<string, Bucket>();
    all.set(scope, buckets);
  }
  return buckets;
}

/** Refills `bucket` for the time since it was last used and takes one request, or says how many seconds to wait. */
export function take(
  bucket: Bucket | undefined,
  now: number,
  limit = REQUESTS_PER_MINUTE,
): { readonly bucket: Bucket; readonly waitSeconds: number } {
  const refilled = bucket === undefined ? limit : Math.min(limit, bucket.tokens + ((now - bucket.at) / 60_000) * limit);
  if (refilled >= 1) return { bucket: { tokens: refilled - 1, at: now }, waitSeconds: 0 };
  return { bucket: { tokens: refilled, at: now }, waitSeconds: Math.ceil(((1 - refilled) * 60) / limit) };
}

/**
 * Returns a per-visitor limiter backed by `globalThis` buckets keyed by `scope`.
 * Visitors are told apart by the header named in `OTTAWA_CLIENT_IP_HEADER`, which the host's proxy sets,
 * such as `fly-client-ip`. Without it, as on a laptop, there is no limit.
 */
export function createRateLimiter(scope: string, limit = REQUESTS_PER_MINUTE): (request: Request, now?: number) => number {
  return (request: Request, now = Date.now()): number => {
    const header = process.env['OTTAWA_CLIENT_IP_HEADER'];
    const raw = header ? request.headers.get(header) : null;
    const visitor = raw ? raw.trim().slice(0, MAX_KEY_LENGTH) : '';
    if (!visitor) return 0;
    const buckets = getBuckets(scope);
    const existing = buckets.get(visitor);
    if (existing === undefined && buckets.size >= MAX_VISITORS) {
      for (const [key, bucket] of buckets) if (take(bucket, now, limit).bucket.tokens >= limit - 1) buckets.delete(key);
      while (buckets.size >= MAX_VISITORS) {
        const oldest = buckets.keys().next().value;
        if (oldest === undefined) break;
        buckets.delete(oldest);
      }
    }
    const { bucket, waitSeconds } = take(existing, now, limit);
    if (existing !== undefined) buckets.delete(visitor);
    buckets.set(visitor, bucket);
    return waitSeconds;
  };
}

/**
 * Seconds `request` must wait on the shared API/MCP bucket, or 0.
 */
export const waitSeconds = createRateLimiter('default', REQUESTS_PER_MINUTE);

/**
 * Seconds `request` must wait on the tighter daily CSV export bucket, or 0.
 */
export const waitSecondsForDailyExport = createRateLimiter('daily-export', DAILY_EXPORT_REQUESTS_PER_MINUTE);

/**
 * Seconds `request` must wait on the strict bug-report bucket, or 0.
 */
export const waitSecondsForBugReport = createRateLimiter('bug-report', BUG_REPORT_REQUESTS_PER_MINUTE);
