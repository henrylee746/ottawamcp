import type { Language } from './language.ts';
import type { ToolFailure } from './tools/caller.ts';

export type Season = 'year-round' | 'summer' | 'unknown';
export type SeasonStatus = 'year-round' | 'summer-open' | 'summer-closed' | 'unknown';

export type ParkAndCycleLot = {
  readonly id: number;
  readonly name: Readonly<Record<Language, string>>;
  readonly latitude: number;
  readonly longitude: number;
  readonly capacity: number | null;
  readonly season: Season;
  readonly paid: boolean | null;
};

export type ParkAndCycleReply = { readonly ok: true; readonly lots: readonly ParkAndCycleLot[] } | { readonly ok: false; readonly error: ToolFailure };

const SUMMER_LOTS_CLOSE = '11-15';
const SUMMER_LOTS_LAST_CLOSED = '04-30';

export function seasonStatus(season: Season, ottawaDate: string): SeasonStatus {
  if (season !== 'summer') return season;
  const monthDay = ottawaDate.slice(5, 10);
  return monthDay >= SUMMER_LOTS_CLOSE || monthDay <= SUMMER_LOTS_LAST_CLOSED ? 'summer-closed' : 'summer-open';
}
