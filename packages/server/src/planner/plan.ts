import { distanceMeters, type LatLon } from '../geo.ts';
import { leastWalkingLegs, type Leg } from './itinerary.ts';
import type { Network } from './network.ts';
import { estimateWalk, RULES, type WalkEstimate } from './rules.ts';
import { createSearch, type Journey, type Trip } from './search.ts';
import type { ServiceDay } from './service-day.ts';

/** Unix seconds. `depart_at` looks for journeys after the time, `arrive_by` for journeys before it. */
export type When = { readonly kind: 'depart_at' | 'arrive_by'; readonly time: number };

export type PlanRequest = {
  readonly network: Network;
  /** Every service day that may run trips between `time` and `maxSearchSeconds` away from it. */
  readonly days: readonly ServiceDay[];
  /** A place is every point a rider may start from, or end at, without walking. */
  readonly from: readonly LatLon[];
  readonly to: readonly LatLon[];
  readonly when: When;
  readonly limit: number;
};

export type Option = Journey & { readonly legs: readonly Leg[] };

export type Plan = {
  readonly options: readonly Option[];
  /** Why `options` is empty, or null when it is not. */
  readonly noTransit: 'no_stop_near_origin' | 'no_stop_near_destination' | 'no_service' | null;
  /** Walking all the way, when the places are close enough. */
  readonly walkOnly: WalkEstimate | null;
  readonly widened: boolean;
};

export function planJourneys({ network, days, from, to, when, limit }: PlanRequest): Plan {
  const walkOnly = directWalk(from, to);
  const trip: Trip = { network, days, access: network.stopsNear(from), egress: network.stopsNear(to) };
  const none = { options: [], walkOnly, widened: false };
  if (trip.access.length === 0) return { ...none, noTransit: 'no_stop_near_origin' };
  if (trip.egress.length === 0) return { ...none, noTransit: 'no_stop_near_destination' };

  // Walking can start at any time, so it beats every ride that takes at least as long.
  const worthRiding = ({ leave, arrive }: Journey) => !walkOnly || arrive - leave < walkOnly.seconds;
  const search = when.kind === 'depart_at' ? leavingAfter : arrivingBefore;
  const { journeys, widened } = search(trip, when.time, worthRiding, walkOnly !== null);
  if (journeys.length === 0) return { ...none, widened, noTransit: 'no_service' };
  const options = choose(journeys, when.kind, limit).map((journey) => ({ ...journey, legs: leastWalkingLegs(trip, journey) }));
  return { options, noTransit: null, walkOnly, widened };
}

function directWalk(from: readonly LatLon[], to: readonly LatLon[]): WalkEstimate | null {
  const distance = Math.min(...from.flatMap((a) => to.map((b) => distanceMeters(a, b))));
  return distance <= RULES.walkOnlyRadius ? estimateWalk(distance) : null;
}

type Found = { readonly journeys: readonly Journey[]; readonly widened: boolean };
type Keep = (journey: Journey) => boolean;

function leavingAfter(trip: Trip, time: number, keep: Keep, firstWindowOnly: boolean): Found {
  const last = firstWindowOnly ? RULES.windowSeconds : RULES.maxSearchSeconds;
  let start = time;
  let journeys: Journey[] = [];
  for (let end = time + RULES.windowSeconds; end <= time + last; end += RULES.windowSeconds) {
    const search = createSearch(trip);
    // Journeys leaving after the window come first so that they rule out worse ones inside it.
    const laterArrival = search.leavingFrom(end + 1);
    journeys = search.leavingBetween(start, end).filter(keep);
    const earliest = Math.min(...journeys.map((journey) => journey.arrive));
    // Keep going while leaving later still arrives sooner, as happens overnight.
    if (laterArrival === null || laterArrival >= earliest) break;
    if (journeys.length === 0) start = end + 1;
  }
  const widened = journeys.length === 0 ? !firstWindowOnly : start > time;
  return { journeys, widened };
}

function arrivingBefore(trip: Trip, time: number, keep: Keep, firstWindowOnly: boolean): Found {
  const last = firstWindowOnly ? RULES.windowSeconds : RULES.maxSearchSeconds;
  for (let offset = RULES.windowSeconds; offset <= last; offset += RULES.windowSeconds) {
    if (createSearch(trip, time).leavingFrom(time - offset) === null) continue;
    const search = createSearch(trip, time);
    const journeys = search.leavingBetween(time - offset, time).filter(keep);
    const latest = journeys[0];
    if (!latest) continue;
    const start = latest.leave - RULES.windowSeconds;
    const earlier = search.leavingBetween(start, time - offset - 1).filter(keep);
    return {
      journeys: [...journeys.filter((journey) => journey.leave >= start), ...earlier],
      widened: offset > RULES.windowSeconds,
    };
  }
  return { journeys: [], widened: !firstWindowOnly };
}

/** The first `limit` journeys for the rider's purpose. The last place goes to the one with the fewest changes. */
function choose(journeys: readonly Journey[], kind: When['kind'], limit: number): Journey[] {
  const ordered = journeys.toSorted((a, b) =>
    kind === 'depart_at'
      ? a.arrive - b.arrive || a.rides - b.rides || b.leave - a.leave
      : b.leave - a.leave || a.arrive - b.arrive || a.rides - b.rides,
  );
  const chosen = ordered.slice(0, limit);
  const fewest = Math.min(...journeys.map((journey) => journey.rides));
  const simplest = ordered.find((journey) => journey.rides === fewest);
  if (limit > 1 && simplest && !chosen.includes(simplest)) chosen[chosen.length - 1] = simplest;
  return chosen;
}
