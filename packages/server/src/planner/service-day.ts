import type { Network, Pattern } from './network.ts';

/**
 * Trips of one pattern in an order where none overtakes another, so the first trip a rider can catch
 * at a stop is also the first to arrive everywhere after it. Trip `t` is at position `p` at
 * `arrive[t * stops.length + p]`. Times are Unix seconds.
 */
export type Line = {
  readonly pattern: Pattern;
  readonly trips: readonly number[];
  readonly arrive: Float64Array;
  readonly depart: Float64Array;
};

export type ServiceDay = {
  readonly lines: readonly Line[];
  /** Calls at stop `s` are entries `callsFrom[s]` up to `callsFrom[s + 1]` of `callLine` and `callPosition`. */
  readonly callsFrom: Int32Array;
  readonly callLine: Int32Array;
  readonly callPosition: Int32Array;
};

export type DayTrip = { readonly id: number; readonly start: number; readonly timing: Timing };
export type Timing = { readonly pattern: number; readonly arrive: Int32Array; readonly depart: Int32Array };

export function buildServiceDay(network: Network, trips: Iterable<DayTrip>): ServiceDay {
  const byPattern = new Map<number, DayTrip[]>();
  for (const trip of trips) {
    const group = byPattern.get(trip.timing.pattern);
    if (group) group.push(trip);
    else byPattern.set(trip.timing.pattern, [trip]);
  }
  const lines: Line[] = [];
  for (const [patternId, group] of byPattern) {
    const pattern = network.patterns.get(patternId);
    if (!pattern) throw new Error(`trip on unknown pattern ${patternId}`);
    for (const ordered of splitOvertaking(group)) lines.push(toLine(pattern, ordered));
  }
  return { lines, ...indexCalls(network.stopIdLimit, lines) };
}

function splitOvertaking(trips: readonly DayTrip[]): DayTrip[][] {
  const groups: DayTrip[][] = [];
  for (const trip of trips.toSorted((a, b) => a.start - b.start)) {
    const group = groups.find((candidate) => !overtakes(trip, candidate.at(-1)!));
    if (group) group.push(trip);
    else groups.push([trip]);
  }
  return groups;
}

function overtakes(later: DayTrip, earlier: DayTrip): boolean {
  if (later.timing === earlier.timing) return false;
  const headStart = later.start - earlier.start;
  return later.timing.arrive.some(
    (arrive, i) =>
      headStart + arrive < earlier.timing.arrive[i]! || headStart + later.timing.depart[i]! < earlier.timing.depart[i]!,
  );
}

function toLine(pattern: Pattern, trips: readonly DayTrip[]): Line {
  const width = pattern.stops.length;
  const arrive = new Float64Array(trips.length * width);
  const depart = new Float64Array(trips.length * width);
  for (const [t, { start, timing }] of trips.entries()) {
    for (let p = 0; p < width; p++) {
      arrive[t * width + p] = start + timing.arrive[p]!;
      depart[t * width + p] = start + timing.depart[p]!;
    }
  }
  return { pattern, trips: trips.map((trip) => trip.id), arrive, depart };
}

function indexCalls(stopIdLimit: number, lines: readonly Line[]) {
  const callsFrom = new Int32Array(stopIdLimit + 1);
  for (const { pattern } of lines) for (const stop of pattern.stops) callsFrom[stop + 1]!++;
  for (let stop = 0; stop < stopIdLimit; stop++) callsFrom[stop + 1]! += callsFrom[stop]!;
  const next = callsFrom.slice();
  const callLine = new Int32Array(callsFrom[stopIdLimit]!);
  const callPosition = new Int32Array(callLine.length);
  for (const [line, { pattern }] of lines.entries()) {
    for (const [position, stop] of pattern.stops.entries()) {
      const at = next[stop]!++;
      callLine[at] = line;
      callPosition[at] = position;
    }
  }
  return { callsFrom, callLine, callPosition };
}
