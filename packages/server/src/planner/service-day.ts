import type { Prediction } from '../live/predict.ts';
import type { Mode } from '../schedule/mode.ts';
import type { Network, Pattern } from './network.ts';

/**
 * Trips of one pattern in an order where none overtakes another, so the first trip a rider can catch
 * at a stop is also the first to arrive everywhere after it. Trip `t` is at position `p` at
 * `arrive[t * stops.length + p]`. Times are Unix seconds.
 */
export type Line = {
  readonly pattern: Pattern;
  readonly mode: Mode;
  readonly trips: readonly DayTrip[];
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

/** A trip on one day. `start` and `timing` are always the timetable's. `live` holds the expected times when they are known. */
export type DayTrip = {
  readonly id: number;
  /** Row id of the trip's route. */
  readonly route: number;
  /** Service date, as `toGtfsDate` writes it. */
  readonly date: number;
  readonly mode: Mode;
  readonly start: number;
  readonly timing: Timing;
  readonly live: Prediction | null;
};
export type Timing = { readonly pattern: number; readonly arrive: Int32Array; readonly depart: Int32Array };

export function buildServiceDay(network: Network, trips: Iterable<DayTrip>): ServiceDay {
  // Trips that will skip the same stops of a pattern share a version of it without those stops.
  const groups = new Map<string, DayTrip[]>();
  for (const trip of trips) {
    const key = `${trip.timing.pattern}:${trip.mode}:${trip.live?.skipped ?? ''}`;
    const group = groups.get(key);
    if (group) group.push(trip);
    else groups.set(key, [trip]);
  }
  const lines: Line[] = [];
  for (const group of groups.values()) {
    const { timing, mode, live } = group[0]!;
    const pattern = network.patterns.get(timing.pattern);
    if (!pattern) throw new Error(`trip on unknown pattern ${timing.pattern}`);
    const served = live?.skipped.length ? withoutStops(pattern, live.skipped) : pattern;
    for (const ordered of splitOvertaking(group)) lines.push(toLine(served, mode, ordered));
  }
  return { lines, ...indexCalls(network.stopIdLimit, lines) };
}

/** Keeps only lines whose mode is in `modes`, rebuilding the stop-call index. */
export function filterServiceDay(day: ServiceDay, modes: ReadonlySet<Mode>): ServiceDay {
  const lines = day.lines.filter((line) => modes.has(line.mode));
  if (lines.length === day.lines.length) return day;
  return { lines, ...indexCalls(day.callsFrom.length - 1, lines) };
}

function withoutStops(pattern: Pattern, skipped: readonly number[]): Pattern {
  const canBoard = pattern.canBoard.slice();
  const canAlight = pattern.canAlight.slice();
  for (const position of skipped) canBoard[position] = canAlight[position] = 0;
  return { ...pattern, canBoard, canAlight };
}

const arriveAt = ({ start, timing, live }: DayTrip, position: number) => live?.arrive[position] ?? start + timing.arrive[position]!;
const departAt = ({ start, timing, live }: DayTrip, position: number) => live?.depart[position] ?? start + timing.depart[position]!;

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
  if (later.timing === earlier.timing && !later.live && !earlier.live) return false;
  return later.timing.arrive.some((_, p) => arriveAt(later, p) < arriveAt(earlier, p) || departAt(later, p) < departAt(earlier, p));
}

function toLine(pattern: Pattern, mode: Mode, trips: readonly DayTrip[]): Line {
  const width = pattern.stops.length;
  const arrive = new Float64Array(trips.length * width);
  const depart = new Float64Array(trips.length * width);
  for (const [t, trip] of trips.entries()) {
    for (let p = 0; p < width; p++) {
      arrive[t * width + p] = arriveAt(trip, p);
      depart[t * width + p] = departAt(trip, p);
    }
  }
  return { pattern, mode, trips, arrive, depart };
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
