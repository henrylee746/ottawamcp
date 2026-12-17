/** Every assumption the planner makes about riders, in one place. Distances are straight-line metres. */
export const RULES = {
  /** Walked distance is estimated as the straight line times this. */
  walkDetourFactor: 1.3,
  walkMetresPerSecond: 1.2,
  /** Between a place and the first or last stop. */
  accessRadius: 800,
  /** Between two stops when changing vehicles. */
  changeRadius: 300,
  /** A change needs this long even at the same stop. Not applied to the first boarding. */
  minChangeSeconds: 120,
  maxRides: 4,
  /** Places this close also get a walk-only option. */
  walkOnlyRadius: 1500,
  windowSeconds: 90 * 60,
  /** How far the window may move away from the asked time when it holds no journey. */
  maxSearchSeconds: 24 * 3600,
} as const;

export type WalkEstimate = { readonly metres: number; readonly seconds: number };

export function estimateWalk(straightLineMetres: number): WalkEstimate {
  const metres = straightLineMetres * RULES.walkDetourFactor;
  return { metres, seconds: Math.ceil(metres / RULES.walkMetresPerSecond) };
}
