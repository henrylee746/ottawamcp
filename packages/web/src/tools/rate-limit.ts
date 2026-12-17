/** Requests a visitor may make in a burst, which then come back at this many per minute. */
export const REQUESTS_PER_MINUTE = 120;
const MAX_VISITORS = 10_000;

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
  const visitor = header ? request.headers.get(header) : null;
  if (!visitor) return 0;
  if (buckets.size >= MAX_VISITORS) {
    for (const [key, bucket] of buckets) if (take(bucket, now).bucket.tokens >= REQUESTS_PER_MINUTE - 1) buckets.delete(key);
  }
  const { bucket, waitSeconds } = take(buckets.get(visitor), now);
  buckets.set(visitor, bucket);
  return waitSeconds;
}
