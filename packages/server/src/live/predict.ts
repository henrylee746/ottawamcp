import type { LiveCall, LiveTrip } from './trip-updates.ts';

/** One trip's times at each stop, in Unix seconds. `sequence` is the timetable's own stop number; `stopId` is used when live data omits stop_sequence. */
export type Calls = {
  readonly sequence: ArrayLike<number>;
  readonly stopId?: ArrayLike<string>;
  readonly arrive: ArrayLike<number>;
  readonly depart: ArrayLike<number>;
};

export type Prediction = {
  readonly arrive: readonly number[];
  readonly depart: readonly number[];
  /** Positions of stops the vehicle will pass without stopping. */
  readonly skipped: readonly number[];
};

export function matchByStop(scheduled: Calls, byStop: ReadonlyMap<string, readonly LiveCall[]>): Map<number, LiveCall> {
  const matched = new Map<number, LiveCall>();
  if (!scheduled.stopId) return matched;
  const positionsByStop = new Map<string, number[]>();
  for (let position = 0; position < scheduled.stopId.length; position++) {
    const id = scheduled.stopId[position]!;
    let positions = positionsByStop.get(id);
    if (!positions) positionsByStop.set(id, (positions = []));
    positions.push(position);
  }
  for (const [id, positions] of positionsByStop) {
    const calls = byStop.get(id);
    if (!calls || calls.length === 0) continue;
    if (positions.length === 1) {
      matched.set(positions[0]!, calls[0]!);
      continue;
    }
    let nextIndex = 0;
    for (const call of calls) {
      if (nextIndex >= positions.length) break;
      const time = call.arrive ?? call.depart;
      let chosen = nextIndex;
      if (time !== null) {
        let bestDiff = Math.abs(time - scheduled.arrive[positions[nextIndex]!]!);
        for (let i = nextIndex + 1; i < positions.length; i++) {
          const diff = Math.abs(time - scheduled.arrive[positions[i]!]!);
          if (diff < bestDiff) {
            bestDiff = diff;
            chosen = i;
          }
        }
      }
      matched.set(positions[chosen]!, call);
      nextIndex = chosen + 1;
    }
  }
  return matched;
}

/**
 * When a running trip is expected at every stop, or null when the feed predicts nothing about it.
 *
 * - Once a trip is under way, the feed leaves out the stops it has passed.
 * - It often leaves out the last stops too. There the vehicle stays as late as it was at the last prediction.
 * - Before the scheduled start, the feed counts a vehicle waiting at its first stop as leaving at once, up to 14
 *   minutes early. GPS shows them still waiting, so a trip that has not started is never early.
 */
export function predict(scheduled: Calls, trip: Extract<LiveTrip, { kind: 'running' }>, feedMadeAt: number): Prediction | null {
  const byStopMatched = trip.byStop ? matchByStop(scheduled, trip.byStop) : undefined;
  const positions = Array.from(scheduled.sequence, (sequence, position) => ({
    position,
    call: trip.calls.get(sequence) ?? byStopMatched?.get(position),
  }));
  const skipped = positions.filter(({ call }) => call?.skipped).map(({ position }) => position);
  const arrive = Array.from(scheduled.arrive);
  const depart = Array.from(scheduled.depart);
  const first = positions.findIndex(({ call }) => call && !call.skipped && (call.arrive !== null || call.depart !== null));
  if (first === -1) return skipped.length > 0 ? { arrive, depart, skipped } : null;

  const started = feedMadeAt >= scheduled.depart[0]!;
  let late = 0;
  // Times never run backwards, which the search relies on.
  let previous = Number.NEGATIVE_INFINITY;
  for (const { position, call } of positions.slice(first)) {
    const dwell = scheduled.depart[position]! - scheduled.arrive[position]!;
    const predicted = call && !call.skipped ? (call.arrive ?? (call.depart !== null ? call.depart - dwell : null)) : null;
    if (predicted !== null) late = predicted - scheduled.arrive[position]!;
    if (!started) late = Math.max(0, late);
    arrive[position] = Math.max(previous, scheduled.arrive[position]! + late);
    depart[position] = previous = arrive[position]! + dwell;
  }
  const passedBy = started ? Math.min(feedMadeAt, arrive[first]!) : arrive[first]!;
  for (let position = 0; position < first; position++) {
    arrive[position] = Math.min(passedBy, arrive[position]!);
    depart[position] = Math.min(passedBy, depart[position]!);
  }
  return { arrive, depart, skipped };
}
