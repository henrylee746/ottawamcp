import { seasonStatus, type ParkAndCycleLot } from '@ottawamcp/server/park-and-cycle';

type Spot = { readonly latitude: number; readonly longitude: number };

const RIDE_MIN_M = 1000;
const RIDE_MAX_M = 6500;
export const RIDE_MAX_STREET_M = 8000;
export const LOTS_TRIED = 3;
const NEAR_START_M = 1000;

export function metresBetween(a: Spot, b: Spot): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const sine = (degrees: number) => Math.sin(radians(degrees) / 2) ** 2;
  const h = sine(b.latitude - a.latitude) + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * sine(b.longitude - a.longitude);
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

function onTheWay(lot: Spot, start: Spot, end: Spot): boolean {
  const trip = metresBetween(start, end);
  if (trip === 0) return false;
  const toLot = metresBetween(start, lot);
  const toEnd = metresBetween(lot, end);
  const along = (toLot * toLot + trip * trip - toEnd * toEnd) / (2 * trip);
  if (along > trip || along < 0) return false;
  return toLot <= NEAR_START_M || Math.sqrt(Math.max(0, toLot * toLot - along * along)) <= along;
}

export function chooseLots<L extends ParkAndCycleLot>(lots: readonly L[], start: Spot, end: Spot, date: string): L[] {
  const fit = lots.filter((lot) => {
    const ride = metresBetween(lot, end);
    return seasonStatus(lot.season, date) !== 'summer-closed' && ride >= RIDE_MIN_M && ride <= RIDE_MAX_M && onTheWay(lot, start, end);
  });
  return fit.sort((a, b) => metresBetween(start, a) - metresBetween(start, b)).slice(0, LOTS_TRIED);
}

type Option = { readonly legs: readonly { readonly kind: string }[]; readonly bike_metres?: number | undefined };

/** Where the bike-only option is among `options`, or -1 when there is none or its streets run too far. */
export function rideIndex(options: readonly Option[]): number {
  return options.findIndex((option) => option.legs.every((leg) => leg.kind === 'bike') && (option.bike_metres ?? 0) <= RIDE_MAX_STREET_M);
}
