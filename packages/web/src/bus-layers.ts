export type BusLayerChoice = { readonly ocBuses: boolean; readonly stoBuses: boolean };

/** What the map shows, or null while it is too far out for city buses or not ready. */
export type BusView = { readonly west: number; readonly south: number; readonly east: number; readonly north: number } | null;

/** The most `trip_ids` that `live_buses` takes. */
const MAX_TRIPS = 500;
/** Degrees. A bus is drawn up to about 1 km ahead of its report, so one reported just outside the view can be in it. */
const VIEW_EDGE = 0.015;

export function isStoBus(tripId: string): boolean {
  return tripId.includes(':sto:');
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

/** The trips to ask positions for: those with a bus of a checked agency in `view`. It does not depend on which bus is open, so a click never changes the request. */
export function tripsInView(
  allBuses: readonly { readonly trip_id: string; readonly latitude: number; readonly longitude: number }[],
  view: BusView,
  layers: BusLayerChoice,
): string[] {
  if (!view) return [];
  const inside = filterOtherBuses(allBuses, [], layers).filter(
    ({ latitude, longitude }) =>
      longitude >= view.west - VIEW_EDGE && longitude <= view.east + VIEW_EDGE && latitude >= view.south - VIEW_EDGE && latitude <= view.north + VIEW_EDGE,
  );
  return [...new Set(inside.map((bus) => bus.trip_id))].sort().slice(0, MAX_TRIPS);
}
