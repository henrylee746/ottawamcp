import type { LiveTrip } from './trip-updates.ts';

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

/**
 * When a running trip is expected at every stop, or null when the feed predicts nothing about it.
 *
 * - Once a trip is under way, the feed leaves out the stops it has passed.
 * - It often leaves out the last stops too. There the vehicle stays as late as it was at the last prediction.
 * - Before the scheduled start, the feed counts a vehicle waiting at its first stop as leaving at once, up to 14
 *   minutes early. GPS shows them still waiting, so a trip that has not started is never early.
 */
export function predict(scheduled: Calls, trip: Extract<LiveTrip, { kind: 'running' }>, feedMadeAt: number): Prediction | null {
  const positions = Array.from(scheduled.sequence, (sequence, position) => ({
    position,
    call: trip.calls.get(sequence) ?? (scheduled.stopId ? trip.byStop?.get(scheduled.stopId[position]!) : undefined),
  }));
  const skipped = positions.filter(({ call }) => call?.skipped).map(({ position }) => position);
  const arrive = Array.from(scheduled.arrive);
  const depart = Array.from(scheduled.depart);
  const first = positions.findIndex(({ call }) => call && (call.arrive !== null || call.depart !== null));
  if (first === -1) return skipped.length > 0 ? { arrive, depart, skipped } : null;

  const started = feedMadeAt >= scheduled.depart[0]!;
  let late = 0;
  // Times never run backwards, which the search relies on.
  let previous = Number.NEGATIVE_INFINITY;
  for (const { position, call } of positions.slice(first)) {
    const dwell = scheduled.depart[position]! - scheduled.arrive[position]!;
    const predicted = call?.arrive ?? (call && call.depart !== null ? call.depart - dwell : null);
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
