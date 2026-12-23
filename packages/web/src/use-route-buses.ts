import { useMemo } from 'react';
import { type BusDirection, type BusDirections, busesOn } from './bus-layers.ts';
import { busesOf, NO_TRACKS, tracksOf } from './bus-track.ts';
import type { ToolArguments } from './tools/caller.ts';
import { useTool, useToolKeepingLast } from './tools/client.ts';
import { useMinutes } from './use-minutes.ts';

export type RouteDirection = {
  readonly route: string;
  readonly agency: NonNullable<ToolArguments<'route_schedule'>['agency']>;
  readonly shown: BusDirection;
  /** Every direction of the route on the date the page shows, `shown` among them. */
  readonly listed: readonly BusDirection[];
};

const NO_DIRECTIONS: BusDirections = {};

/** The buses now going one way on a route, with tracks when `smooth`, and the answer they came from. Null asks for nothing. */
export function useRouteBuses(direction: RouteDirection | null, smooth: boolean) {
  const { route, agency, shown, listed } = direction ?? {};
  const minutes = useMinutes(direction !== null, 30_000);
  const reported = useTool('live_buses', route === undefined ? null : { route, limit: 2000 }, minutes);
  // Tracks come only for trips asked for by id. Every direction is asked for, so that switching between them does not wait.
  const trips = smooth ? [...new Set(busesOf(reported).map((bus) => bus.trip_id))].sort() : [];
  const tracked = useToolKeepingLast('live_buses', trips.length > 0 ? { trip_ids: trips, limit: 2000 } : null, minutes);
  const answer = tracked.status === 'ready' ? tracked : reported;
  const all = busesOf(answer);
  const known = reported.status === 'ready' ? reported.answer.directions : NO_DIRECTIONS;
  const buses = useMemo(() => (agency && shown && listed ? busesOn(all, agency, shown, listed, known) : []), [all, agency, shown, listed, known]);
  return { answer, buses, tracks: smooth ? tracksOf(answer) : NO_TRACKS };
}
