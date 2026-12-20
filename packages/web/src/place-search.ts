import type { ToolAnswer } from './tools/caller.ts';

export type FoundStop = ToolAnswer<'find_stop'>['stops'][number];
export type FoundPlace = ToolAnswer<'find_place'>['places'][number];

export type Suggestion =
  | { readonly kind: 'stop'; readonly stop: FoundStop }
  | { readonly kind: 'place'; readonly place: FoundPlace };

export type SuggestionGroup = {
  readonly kind: 'stops' | 'places';
  readonly items: readonly Suggestion[];
};

const STOP_CODE = /^\d{4}$/;
const STREET_NUMBER_PREFIX = /^\d+[a-z]?\s+\p{L}/iu;
const POSTAL_CODE = /^[a-z]\d[a-z]\s*\d[a-z]\d$/i;

export function shouldSearchPlaces(query: string): boolean {
  const trimmed = query.trim();
  return trimmed.length >= 3 && !STOP_CODE.test(trimmed);
}

export function looksLikeAddress(query: string): boolean {
  const trimmed = query.trim();
  return STREET_NUMBER_PREFIX.test(trimmed) || POSTAL_CODE.test(trimmed);
}

export function formatPlaceLabel(place: { name: string; address: string | null }): string {
  if (!place.address) return place.name;
  const firstPart = place.address.split(',')[0]?.trim();
  if (!firstPart) return place.name;
  if (firstPart.toLowerCase() === place.name.toLowerCase()) return place.name;
  return STREET_NUMBER_PREFIX.test(firstPart) ? `${place.name}, ${firstPart}` : place.name;
}

export function groupSuggestions(
  query: string,
  stops: readonly FoundStop[],
  places: readonly FoundPlace[],
): { readonly groups: readonly SuggestionGroup[]; readonly items: readonly Suggestion[] } {
  const stopGroup: SuggestionGroup = { kind: 'stops', items: stops.map((stop) => ({ kind: 'stop', stop })) };
  const placeGroup: SuggestionGroup = { kind: 'places', items: places.map((place) => ({ kind: 'place', place })) };
  const ordered = looksLikeAddress(query) ? [placeGroup, stopGroup] : [stopGroup, placeGroup];
  const groups = ordered.filter((group) => group.items.length > 0);
  return { groups, items: groups.flatMap((group) => group.items) };
}

/** What choosing a suggestion hands on, and all that a remembered choice keeps. */
export type PickedStop = Pick<FoundStop, 'stop_code' | 'name' | 'latitude' | 'longitude'>;
export type Picked = { readonly kind: 'stop'; readonly stop: PickedStop } | { readonly kind: 'place'; readonly place: FoundPlace };
