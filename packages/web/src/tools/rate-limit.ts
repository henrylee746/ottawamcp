/** Requests a visitor may make in a burst, which then come back at this many per minute. */
export const REQUESTS_PER_MINUTE = 120;
const MAX_VISITORS = 10_000;
const MAX_KEY_LENGTH = 128;

export type Bucket = { readonly tokens: number; readonly at: number };

/** Refills `bucket` for the time since it was last used and takes one request, or says how many seconds to wait. */
export function take(bucket: Bucket | undefined, now: number): { readonly bucket: Bucket; readonly waitSeconds: number } {
  const refilled = bucket === undefined ? REQUESTS_PER_MINUTE : Math.min(REQUESTS_PER_MINUTE, bucket.tokens + ((now - bucket.at) / 60_000) * REQUESTS_PER_MINUTE);
  if (refilled >= 1) return { bucket: { tokens: refilled - 1, at: now }, waitSeconds: 0 };
  return { bucket: { tokens: refilled, at: now }, waitSeconds: Math.ceil(((1 - refilled) * 60) / REQUESTS_PER_MINUTE) };
}

const buckets = new Map<string, Bucket>();

/**
 * Seconds `request` must wait, or 0. Visitors are told apart by the header named in `OTTAWA_CLIENT_IP_HEADER`,
 * which the host's proxy sets, such as `fly-client-ip`. Without it, as on a laptop, there is no limit.
 */
export function waitSeconds(request: Request, now = Date.now()): number {
  const header = process.env['OTTAWA_CLIENT_IP_HEADER'];
  const raw = header ? request.headers.get(header) : null;
  const visitor = raw ? raw.trim().slice(0, MAX_KEY_LENGTH) : '';
  if (!visitor) return 0;
  const existing = buckets.get(visitor);
  if (existing === undefined && buckets.size >= MAX_VISITORS) {
    for (const [key, bucket] of buckets) if (take(bucket, now).bucket.tokens >= REQUESTS_PER_MINUTE - 1) buckets.delete(key);
    while (buckets.size >= MAX_VISITORS) {
      const oldest = buckets.keys().next().value;
      if (oldest === undefined) break;
      buckets.delete(oldest);
    }
  }
  const { bucket, waitSeconds } = take(existing, now);
  if (existing !== undefined) buckets.delete(visitor);
  buckets.set(visitor, bucket);
  return waitSeconds;
}
