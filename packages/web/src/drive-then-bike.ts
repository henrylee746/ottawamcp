import { seasonStatus, type ParkAndCycleLot } from './park-and-cycle.ts';

type Spot = { readonly latitude: number; readonly longitude: number };

/** Straight-line limits on the ride. Below the first it is not worth parking. The server plans bike rides up to 8 km of street. */
const RIDE_MIN_M = 1000;
const RIDE_MAX_M = 6500;
/** A lot this close to the start counts wherever it lies, as long as it is not behind. */
const NEAR_START_M = 1000;

export function metresBetween(a: Spot, b: Spot): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const sine = (degrees: number) => Math.sin(radians(degrees) / 2) ** 2;
  const h = sine(b.latitude - a.latitude) + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * sine(b.longitude - a.longitude);
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** Ahead of the start, not past the destination, and no farther off the straight trip than along it, as for Park & Ride. */
function onTheWay(lot: Spot, start: Spot, end: Spot): boolean {
  const trip = metresBetween(start, end);
  if (trip === 0) return false;
  const toLot = metresBetween(start, lot);
  const toEnd = metresBetween(lot, end);
  const along = (toLot * toLot + trip * trip - toEnd * toEnd) / (2 * trip);
  if (along > trip || along < 0) return false;
  return toLot <= NEAR_START_M || Math.sqrt(Math.max(0, toLot * toLot - along * along)) <= along;
}

/** The lot nearest the start that is open on `date`, is on the way and leaves a ride worth taking. */
export function chooseLot<L extends ParkAndCycleLot>(lots: readonly L[], start: Spot, end: Spot, date: string): L | null {
  const fit = lots.filter((lot) => {
    const ride = metresBetween(lot, end);
    return seasonStatus(lot.season, date) !== 'summer-closed' && ride >= RIDE_MIN_M && ride <= RIDE_MAX_M && onTheWay(lot, start, end);
  });
  return fit.sort((a, b) => metresBetween(start, a) - metresBetween(start, b))[0] ?? null;
}
