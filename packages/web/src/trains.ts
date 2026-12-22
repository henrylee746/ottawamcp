import type { ScheduledTrain } from '@ottawamcp/server';
import { type Drawn, play } from './bus-track.ts';
import type { ToolFailure } from './tools/caller.ts';

export type TrainsReply = { readonly ok: true; readonly trains: readonly ScheduledTrain[] } | { readonly ok: false; readonly error: ToolFailure };

/** Where to draw each train at `now`, in Unix seconds. One that has not left, has arrived, or whose track has run out is not drawn. */
export function runningTrains(trains: readonly ScheduledTrain[], now: number): { readonly line: string; readonly position: Drawn['position'] }[] {
  return trains
    .filter(({ track }) => track[0]![0] <= now && now < track.at(-1)![0])
    .map(({ line, track }) => ({ line, position: play(track, now, undefined).position }));
}
