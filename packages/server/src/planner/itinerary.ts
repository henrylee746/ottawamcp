import type { Pattern, StopWalk } from './network.ts';
import { RULES } from './rules.ts';
import type { Journey, Trip } from './search.ts';
import type { DayTrip } from './service-day.ts';
import type { Walk } from './walking.ts';

export type Ride = {
  readonly kind: 'ride';
  readonly trip: DayTrip;
  readonly pattern: Pattern;
  readonly fromPosition: number;
  readonly toPosition: number;
  readonly depart: number;
  readonly arrive: number;
};

/** `fromStop` is null when the leg starts at the origin, `toStop` when it ends at the destination. */
export type WalkLeg = Walk & {
  readonly kind: 'walk';
  readonly mode?: 'walk' | 'bike';
  readonly fromStop: number | null;
  readonly toStop: number | null;
  readonly depart: number;
};

export type Leg = Ride | WalkLeg;

/** A way of being at a stop at `time` having walked `metres` so far. */
type Reached = { readonly time: number; readonly metres: number; readonly via: Step };
type Step =
  | { readonly kind: 'start'; readonly walk: StopWalk }
  | { readonly kind: 'ride'; readonly ride: Ride; readonly after: Reached }
  | { readonly kind: 'change'; readonly walk: StopWalk; readonly fromStop: number; readonly after: Reached };

/**
 * The legs of `journey` that involve the least walking. The search settles when to leave and arrive;
 * many combinations of trips and change points usually fit those times, so this walks through all of
 * them, keeping at each stop the ways that no other way beats on both time and walking.
 */
export function leastWalkingLegs({ network, days, access, egress }: Trip, { leave, arrive, rides }: Journey): Leg[] {
  const egressAt = new Map(egress.map((walk) => [walk.stop, walk]));
  let best: { reached: Reached; walk: StopWalk; metres: number } | null = null;
  let ready = new Map<number, Reached[]>();
  for (const walk of access) keep(ready, walk.stop, { time: leave + walk.seconds, metres: walk.metres, via: { kind: 'start', walk } });

  for (let ride = 1; ride <= rides; ride++) {
    const alighted = new Map<number, Reached[]>();
    for (const day of days) {
      const scanFrom = new Map<number, number>();
      for (const stop of ready.keys()) {
        for (let call = day.callsFrom[stop]!; call < day.callsFrom[stop + 1]!; call++) {
          const line = day.callLine[call]!;
          const position = day.callPosition[call]!;
          if (position < (scanFrom.get(line) ?? Number.POSITIVE_INFINITY)) scanFrom.set(line, position);
        }
      }
      for (const [lineIndex, first] of scanFrom) {
        const { pattern, trips, arrive: arrives, depart: departs } = day.lines[lineIndex]!;
        const width = pattern.stops.length;
        for (const [t, trip] of trips.entries()) {
          if (departs[t * width + first]! > arrive) break;
          if (arrives[t * width + width - 1]! < leave) continue;
          let aboard: { after: Reached; position: number } | null = null;
          for (let p = first; p < width; p++) {
            const stop = pattern.stops[p]!;
            const time = arrives[t * width + p]!;
            if (time > arrive) break;
            if (aboard && pattern.canAlight[p] === 1) {
              const { after, position } = aboard;
              const leg: Ride = {
                kind: 'ride',
                trip,
                pattern,
                fromPosition: position,
                toPosition: p,
                depart: departs[t * width + position]!,
                arrive: time,
              };
              keep(alighted, stop, { time, metres: after.metres, via: { kind: 'ride', ride: leg, after } });
            }
            if (pattern.canBoard[p] === 1) {
              const after = ready.get(stop)?.findLast((way) => way.time <= departs[t * width + p]!);
              if (after && (!aboard || after.metres < aboard.after.metres)) aboard = { after, position: p };
            }
          }
        }
      }
    }

    ready = new Map();
    for (const [stop, ways] of alighted) {
      const last = egressAt.get(stop);
      for (const way of ways) {
        if (last && way.time + last.seconds <= arrive && (!best || way.metres + last.metres < best.metres)) {
          best = { reached: way, walk: last, metres: way.metres + last.metres };
        }
        if (ride === rides) continue;
        for (const walk of network.changesAt(stop)) {
          const time = way.time + Math.max(RULES.minChangeSeconds, walk.seconds);
          if (time > arrive) continue;
          keep(ready, walk.stop, { time, metres: way.metres + walk.metres, via: { kind: 'change', walk, fromStop: stop, after: way } });
        }
      }
    }
  }
  if (!best) throw new Error('the search reported a journey that cannot be rebuilt');
  return toLegs(best.reached, best.walk, network.accessMode);
}

/** Adds `way` unless another is as early with as little walking. Each list stays sorted by time, with walking falling. */
function keep(ways: Map<number, Reached[]>, stop: number, way: Reached): void {
  const list = ways.get(stop);
  if (!list) {
    ways.set(stop, [way]);
    return;
  }
  let at = list.length;
  while (at > 0 && list[at - 1]!.time > way.time) at--;
  if (at > 0 && list[at - 1]!.metres <= way.metres) return;
  if (at > 0 && list[at - 1]!.time === way.time) at--;
  let beaten = at;
  while (beaten < list.length && list[beaten]!.metres >= way.metres) beaten++;
  list.splice(at, beaten - at, way);
}

function toLegs(end: Reached, lastWalk: StopWalk, accessMode: 'walk' | 'bike'): Leg[] {
  const legs: Leg[] = [];
  const addWalk = (walk: StopWalk, fromStop: number | null, toStop: number | null, depart: number) => {
    const mode = fromStop === null || toStop === null ? accessMode : 'walk';
    if (walk.metres > 0) legs.push({ kind: 'walk', mode, fromStop, toStop, depart, metres: walk.metres, seconds: walk.seconds, estimated: walk.estimated });
  };
  addWalk(lastWalk, lastWalk.stop, null, end.time);
  for (let reached: Reached | null = end; reached; ) {
    const { via }: Reached = reached;
    switch (via.kind) {
      case 'start':
        addWalk(via.walk, null, via.walk.stop, reached.time - via.walk.seconds);
        reached = null;
        break;
      case 'ride':
        legs.push(via.ride);
        reached = via.after;
        break;
      case 'change':
        addWalk(via.walk, via.fromStop, via.walk.stop, via.after.time);
        reached = via.after;
        break;
    }
  }
  return legs.reverse();
}
