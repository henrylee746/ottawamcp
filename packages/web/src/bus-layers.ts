export type BusLayerChoice = { readonly ocBuses: boolean; readonly stoBuses: boolean };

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
