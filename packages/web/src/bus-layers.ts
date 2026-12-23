import type { Tracks } from './bus-track.ts';
import type { ToolAnswer } from './tools/caller.ts';

export type BusLayerChoice = { readonly ocBuses: boolean; readonly stoBuses: boolean };

/** By `trip_id`, the directions of its route that a bus could be on. */
export type BusDirections = ToolAnswer<'live_buses'>['directions'];
export type BusDirection = BusDirections[string][number];

/** What the map shows, or null while it is too far out for city buses or not ready. */
export type BusView = { readonly west: number; readonly south: number; readonly east: number; readonly north: number } | null;

/** The most `trip_ids` that `live_buses` takes. */
const MAX_TRIPS = 500;
/** Degrees, about 2 km. A bus is drawn ahead of its report, so one reported just outside the view can be in it. */
const VIEW_EDGE = 0.025;

export function isStoBus(tripId: string): boolean {
  return tripId.includes(':sto:');
}

function sameDirection(a: BusDirection, b: BusDirection): boolean {
  return a.headsign === b.headsign && a.from.name === b.from.name && a.from.stop_code === b.from.stop_code && a.to.name === b.to.name && a.to.stop_code === b.to.stop_code;
}

/**
 * The buses of `agency` going `direction`, one of the `listed` directions of a route. Both agencies can use one route
 * number. A bus that `known` puts on none of the listed ones is matched by its destination.
 */
export function busesOn<B extends { readonly trip_id: string; readonly headsign: string | null }>(
  buses: readonly B[],
  agency: 'oc-transpo' | 'sto',
  direction: BusDirection,
  listed: readonly BusDirection[],
  known: BusDirections,
): B[] {
  return buses.filter((bus) => {
    if (isStoBus(bus.trip_id) !== (agency === 'sto')) return false;
    const on = (known[bus.trip_id] ?? []).filter((found) => listed.some((each) => sameDirection(each, found)));
    return on.length > 0 ? on.some((found) => sameDirection(found, direction)) : bus.headsign === direction.headsign;
  });
}

/** Keeps city-wide buses enabled by the agency checkboxes, omitting any already shown as own buses. */
export function filterOtherBuses<B extends { readonly trip_id: string }>(
  allBuses: readonly B[],
  ownBuses: readonly B[],
  layers: BusLayerChoice,
): B[] {
  return allBuses.filter((bus) => {
    if (ownBuses.some((own) => own.trip_id === bus.trip_id)) return false;
    return isStoBus(bus.trip_id) ? layers.stoBuses : layers.ocBuses;
  });
}

/**
 * The trips to ask positions for: those with a bus of a checked agency reported in `view`, or whose track in `held`
 * crosses it, because a fast bus is drawn far ahead of its report. It does not depend on which bus is open, so a
 * click never changes the request.
 */
export function tripsInView(
  allBuses: readonly { readonly trip_id: string; readonly latitude: number; readonly longitude: number }[],
  view: BusView,
  layers: BusLayerChoice,
  held: Tracks,
): string[] {
  if (!view) return [];
  const within = (longitude: number, latitude: number, edge: number) =>
    longitude >= view.west - edge && longitude <= view.east + edge && latitude >= view.south - edge && latitude <= view.north + edge;
  const inside = filterOtherBuses(allBuses, [], layers).filter(
    ({ trip_id, latitude, longitude }) =>
      within(longitude, latitude, VIEW_EDGE) || Object.values(held[trip_id] ?? {}).some((track) => track.some(([, , lon, lat]) => within(lon, lat, 0))),
  );
  return [...new Set(inside.map((bus) => bus.trip_id))].sort().slice(0, MAX_TRIPS);
}
