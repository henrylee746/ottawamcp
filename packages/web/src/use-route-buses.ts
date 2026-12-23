import { useMemo } from 'react';
import { busesToward } from './bus-layers.ts';
import { busesOf, NO_TRACKS, tracksOf } from './bus-track.ts';
import type { ToolArguments } from './tools/caller.ts';
import { useTool, useToolKeepingLast } from './tools/client.ts';
import { useMinutes } from './use-minutes.ts';

export type RouteDirection = { readonly route: string; readonly agency: NonNullable<ToolArguments<'route_schedule'>['agency']>; readonly headsign: string };

/** The buses now going one way on a route, with tracks when `smooth`, and the answer they came from. Null asks for nothing. */
export function useRouteBuses(direction: RouteDirection | null, smooth: boolean) {
  const { route, agency, headsign } = direction ?? {};
  const minutes = useMinutes(direction !== null, 30_000);
  const reported = useTool('live_buses', route === undefined ? null : { route, limit: 2000 }, minutes);
  // Tracks come only for trips asked for by id. Both directions are asked for, so that switching between them does not wait.
  const trips = smooth ? [...new Set(busesOf(reported).map((bus) => bus.trip_id))].sort() : [];
  const tracked = useToolKeepingLast('live_buses', trips.length > 0 ? { trip_ids: trips, limit: 2000 } : null, minutes);
  const answer = tracked.status === 'ready' ? tracked : reported;
  const all = busesOf(answer);
  const buses = useMemo(() => (agency && headsign ? busesToward(all, agency, headsign) : []), [all, agency, headsign]);
  return { answer, buses, tracks: smooth ? tracksOf(answer) : NO_TRACKS };
}
