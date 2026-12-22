/** Every assumption the planner makes about riders, in one place. Distances are straight-line metres. */
export const RULES = {
  /** Where no streets are mapped, walked distance is estimated as the straight line times this. */
  walkDetourFactor: 1.3,
  walkMetresPerSecond: 1.2,
  /** Along streets, a walk may be this many times the straight-line limits below. Longer ones count as out of reach. */
  maxDetour: 2,
  /** Between a place and the first or last stop, unless the rider sets their own walk limit. */
  accessRadius: 800,
  /** Between two stops when changing vehicles. A rider's own walk limit scales it with `accessRadius`. */
  changeRadius: 300,
  /** A change needs this long even at the same stop. Not applied to the first boarding. */
  minChangeSeconds: 120,
  maxRides: 4,
  /** Places this close also get a walk-only option. */
  walkOnlyRadius: 1500,
  /** Where no bike streets are mapped, biking distance is estimated as the straight line times this. */
  bikeDetourFactor: 1.3,
  bikeMetresPerSecond: 4.2,
  /** Between a place and the first or last stop when biking. */
  bikeAccessRadius: 3000,
  /** Places this close also get a bike-only option. */
  bikeOnlyRadius: 8000,
  /** Extra seconds added when locking or racking a bike at a stop. Not charged on bike-only trips. */
  bikeLockSeconds: 60,
  /** Park & Ride or Park and Cycle lots tried, nearest the start first, before saying none has a trip. */
  lotTries: 3,
  /** A ride from a Park and Cycle lot to the destination, in a straight line. Shorter is not worth unloading a bike for. */
  parkAndCycleMinRide: 1000,
  parkAndCycleMaxRide: 6500,
  /** The same ride along streets. */
  parkAndCycleMaxStreetRide: 8000,
  windowSeconds: 90 * 60,
  /** How far the window may move away from the asked time when it holds no journey. */
  maxSearchSeconds: 24 * 3600,
} as const;

/** How far a rider will walk, in straight-line metres. */
export type WalkLimits = { readonly access: number; readonly change: number };

export const DEFAULT_WALK_LIMITS: WalkLimits = { access: RULES.accessRadius, change: RULES.changeRadius };

/** A rider who names a limit for reaching a stop changes vehicles within the same share of it as the default does. */
export function walkLimits(accessMetres: number | undefined): WalkLimits {
  if (accessMetres === undefined || accessMetres === RULES.accessRadius) return DEFAULT_WALK_LIMITS;
  return { access: accessMetres, change: Math.round((accessMetres * RULES.changeRadius) / RULES.accessRadius) };
}
