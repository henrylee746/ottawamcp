/** On time is from this many seconds early up to this many seconds late, both included: 1 minute early to 5 minutes late, the usual transit definition. */
export const ON_TIME_EARLIEST = -60;
export const ON_TIME_LATEST = 300;
/** Fewer observations than this are not summarised. */
export const MIN_OBSERVATIONS = 20;
/** Fewer distinct trips than this are not summarised. One bus run can contribute many stops. */
export const MIN_TRIPS = 10;
/** Fewer distinct service dates than this are not summarised. */
export const MIN_DAYS = 3;

export type DelaySummary = {
  readonly n: number;
  /** Shares of n, from 0 to 1. The three add up to 1. */
  readonly onTime: number;
  readonly early: number;
  readonly late: number;
  readonly median: number;
  readonly p90: number;
};

/** Null for no delays. Callers decide whether n is enough to report. */
export function summariseDelays(delays: readonly number[]): DelaySummary | null {
  if (delays.length === 0) return null;
  const counts = new Map<number, number>();
  for (const delay of delays) counts.set(delay, (counts.get(delay) ?? 0) + 1);
  const sorted = [...counts].sort(([a], [b]) => a - b);
  const share = (count: number) => count / delays.length;
  const countOf = (matches: (delay: number) => boolean) => sorted.reduce((sum, [delay, count]) => (matches(delay) ? sum + count : sum), 0);
  const early = countOf((delay) => delay < ON_TIME_EARLIEST);
  const late = countOf((delay) => delay > ON_TIME_LATEST);
  /** The value at rank ceil(p * n) of all delays in order, so a percentile is always a delay that was observed. */
  const nearestRank = (p: number) => {
    let left = Math.ceil(p * delays.length);
    return sorted.find(([, count]) => (left -= count) <= 0)![0];
  };
  return {
    n: delays.length,
    onTime: share(delays.length - early - late),
    early: share(early),
    late: share(late),
    median: nearestRank(0.5),
    p90: nearestRank(0.9),
  };
}
