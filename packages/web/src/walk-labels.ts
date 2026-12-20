export type WalkLabel = 'less_walking' | 'more_walking';

type ComparableOption = { readonly park_and_ride: object | null; readonly walk_metres: number };

/** Notes whether an option has the least or most walking among comparable (non-Park & Ride) options. */
export function walkLabelFor(option: ComparableOption, all: readonly ComparableOption[]): WalkLabel | null {
  if (option.park_and_ride !== null) return null;
  const comparable = all.filter((other) => other.park_and_ride === null);
  if (comparable.length < 2) return null;
  const walks = comparable.map((other) => other.walk_metres);
  const min = Math.min(...walks);
  const max = Math.max(...walks);
  if (min === max) return null;
  if (option.walk_metres === min) return 'less_walking';
  if (option.walk_metres === max) return 'more_walking';
  return null;
}
