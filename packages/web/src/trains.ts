import type { ScheduledTrain } from '@ottawamcp/server';
import { type Drawn, play } from './bus-track.ts';
import type { ToolFailure } from './tools/caller.ts';

/** `now` is the server's clock, in Unix seconds, when it answered. */
export type TrainsReply = { readonly ok: true; readonly now: number; readonly trains: readonly ScheduledTrain[] } | { readonly ok: false; readonly error: ToolFailure };

/** The tracks, timed by this device's clock. One that is minutes out would otherwise show no trains. */
export function onDeviceClock(trains: readonly ScheduledTrain[], serverNow: number, deviceNow: number): ScheduledTrain[] {
  const ahead = deviceNow - serverNow;
  return trains.map((train) => ({ ...train, track: train.track.map(([at, metres, lon, lat]) => [at + ahead, metres, lon, lat] as const) }));
}

/** Where to draw each train at `now`, in Unix seconds. One that has not left, has arrived, or whose track has run out is not drawn. */
export function runningTrains(trains: readonly ScheduledTrain[], now: number): { readonly line: string; readonly position: Drawn['position'] }[] {
  return trains
    .filter(({ track }) => track[0]![0] <= now && now < track.at(-1)![0])
    .map(({ line, track }) => ({ line, position: play(track, now, undefined).position }));
}
