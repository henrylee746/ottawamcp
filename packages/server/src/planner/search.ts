import type { Network, StopWalk } from './network.ts';
import { RULES } from './rules.ts';
import type { Line, ServiceDay } from './service-day.ts';

/** When a journey leaves and arrives (Unix seconds) and how many vehicles it uses. */
export type Journey = { readonly leave: number; readonly arrive: number; readonly rides: number };

export type Trip = {
  readonly network: Network;
  readonly days: readonly ServiceDay[];
  readonly access: readonly StopWalk[];
  readonly egress: readonly StopWalk[];
};

/**
 * Range RAPTOR. Labels survive between calls, and a journey is reported only when it beats everything
 * found before it. Calls must therefore go from later departures to earlier ones, and what comes out
 * is then Pareto-optimal on leaving later, arriving earlier and using fewer vehicles.
 */
export function createSearch({ network, days, access, egress }: Trip, deadline = Number.POSITIVE_INFINITY) {
  const { maxRides, minChangeSeconds } = RULES;
  const labels = () => new Float64Array(network.stopIdLimit).fill(Number.POSITIVE_INFINITY);
  // Index = number of rides taken. ready[r] is when the next vehicle can be boarded at each stop.
  const arrived = Array.from({ length: maxRides + 1 }, labels);
  const ready = Array.from({ length: maxRides }, labels);
  const atTarget = new Float64Array(maxRides + 1).fill(deadline + 1);
  const egressSeconds = labels();
  for (const walk of egress) egressSeconds[walk.stop] = walk.seconds;

  const lines: Line[] = days.flatMap((day) => day.lines);
  const firstLine: number[] = [];
  for (let d = 0, offset = 0; d < days.length; offset += days[d]!.lines.length, d++) firstLine.push(offset);
  const scanFrom = new Int32Array(lines.length).fill(-1);

  function linesThrough(stops: Iterable<number>): number[] {
    const queue: number[] = [];
    const list = [...stops];
    for (const [d, day] of days.entries()) {
      for (const stop of list) {
        for (let call = day.callsFrom[stop]!; call < day.callsFrom[stop + 1]!; call++) {
          const line = firstLine[d]! + day.callLine[call]!;
          const position = day.callPosition[call]!;
          if (scanFrom[line] === -1) queue.push(line);
          else if (scanFrom[line]! <= position) continue;
          scanFrom[line] = position;
        }
      }
    }
    return queue;
  }

  function rideLine(index: number, ride: number, improved: Set<number>): void {
    const { pattern, trips, arrive, depart } = lines[index]!;
    const { stops, canBoard, canAlight } = pattern;
    const width = stops.length;
    const boardable = ready[ride - 1]!;
    const best = arrived[ride]!;
    let trip = trips.length;
    for (let p = scanFrom[index]!; p < width; p++) {
      const stop = stops[p]!;
      if (trip < trips.length && canAlight[p] === 1) {
        const time = arrive[trip * width + p]!;
        if (time < best[stop]! && time < atTarget[ride]!) {
          for (let r = ride; r <= maxRides; r++) if (time < arrived[r]![stop]!) arrived[r]![stop] = time;
          const done = time + egressSeconds[stop]!;
          for (let r = ride; r <= maxRides; r++) if (done < atTarget[r]!) atTarget[r] = done;
          improved.add(stop);
        }
      }
      if (canBoard[p] === 1 && boardable[stop]! < Number.POSITIVE_INFINITY) trip = firstCatchable(depart, width, p, trip, boardable[stop]!);
    }
    scanFrom[index] = -1;
  }

  function relax(from: Iterable<number>): void {
    let stops = from;
    for (let ride = 1; ride <= maxRides; ride++) {
      const improved = new Set<number>();
      for (const line of linesThrough(stops)) rideLine(line, ride, improved);
      if (improved.size === 0 || ride === maxRides) return;
      const boardable = ready[ride]!;
      const marked = new Set<number>();
      for (const stop of improved) {
        const time = arrived[ride]![stop]!;
        for (const walk of network.changesAt(stop)) {
          const at = time + Math.max(minChangeSeconds, walk.seconds);
          if (at < boardable[walk.stop]! && at < atTarget[ride + 1]!) {
            boardable[walk.stop] = at;
            marked.add(walk.stop);
          }
        }
      }
      stops = marked;
    }
  }

  /** Every moment in [from, to] at which leaving catches a vehicle exactly, latest first, with the stops to go to. */
  function departuresBetween(from: number, to: number): [number, StopWalk[]][] {
    const byLeave = new Map<number, Set<StopWalk>>();
    for (const day of days) {
      for (const walk of access) {
        for (let call = day.callsFrom[walk.stop]!; call < day.callsFrom[walk.stop + 1]!; call++) {
          const { pattern, trips, depart } = day.lines[day.callLine[call]!]!;
          const position = day.callPosition[call]!;
          if (pattern.canBoard[position] !== 1) continue;
          const width = pattern.stops.length;
          let trip = firstCatchable(depart, width, position, trips.length, from + walk.seconds);
          for (; trip < trips.length; trip++) {
            const leave = depart[trip * width + position]! - walk.seconds;
            if (leave > to) break;
            const walks = byLeave.get(leave);
            if (walks) walks.add(walk);
            else byLeave.set(leave, new Set([walk]));
          }
        }
      }
    }
    return [...byLeave].map(([leave, walks]): [number, StopWalk[]] => [leave, [...walks]]).sort((a, b) => b[0] - a[0]);
  }

  return {
    /** Takes in all journeys leaving at or after `from`, without reporting them. Returns the earliest arrival, or null without one. */
    leavingFrom(from: number): number | null {
      for (const walk of access) ready[0]![walk.stop] = from + walk.seconds;
      relax(access.map((walk) => walk.stop));
      const arrive = atTarget[maxRides]!;
      return arrive <= deadline && arrive < Number.POSITIVE_INFINITY ? arrive : null;
    },
    /** Reports the journeys leaving in [from, to], latest first. */
    leavingBetween(from: number, to: number): Journey[] {
      const found: Journey[] = [];
      for (const [leave, walks] of departuresBetween(from, to)) {
        const before = atTarget.slice();
        for (const walk of walks) ready[0]![walk.stop] = leave + walk.seconds;
        relax(walks.map((walk) => walk.stop));
        for (let rides = 1; rides <= maxRides; rides++) {
          const arrive = atTarget[rides]!;
          if (arrive < before[rides]! && arrive < atTarget[rides - 1]!) found.push({ leave, arrive, rides });
        }
      }
      return found;
    },
    reset(): void {
      for (const row of arrived) row.fill(Number.POSITIVE_INFINITY);
      for (const row of ready) row.fill(Number.POSITIVE_INFINITY);
      atTarget.fill(deadline + 1);
    },
  };
}

/** The first trip below `before` that departs position `position` at or after `time`, or `before` if none does. */
function firstCatchable(depart: Float64Array, width: number, position: number, before: number, time: number): number {
  let low = 0;
  let high = before;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (depart[middle * width + position]! < time) low = middle + 1;
    else high = middle;
  }
  return low;
}
