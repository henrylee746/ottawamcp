import * as z from 'zod/v4';
import type { Language } from './language.ts';
import type { ToolFailure } from './tools/caller.ts';

/** NCC "Park and Cycle" lots: leave the car, then bike the rest of the way. */

export type Season = 'year-round' | 'summer' | 'unknown';
export type SeasonStatus = 'year-round' | 'summer-open' | 'summer-closed' | 'unknown';

export type ParkAndCycleLot = {
  readonly id: number;
  readonly name: Readonly<Record<Language, string>>;
  readonly latitude: number;
  readonly longitude: number;
  readonly capacity: number | null;
  readonly season: Season;
  /** Null when the NCC data does not say. */
  readonly paid: boolean | null;
};

export type ParkAndCycleReply = { readonly ok: true; readonly lots: readonly ParkAndCycleLot[] } | { readonly ok: false; readonly error: ToolFailure };

const SEASONS: Partial<Record<string, Season>> = { ALL: 'year-round', SUM: 'summer' };
const FEES: Partial<Record<string, boolean>> = { YES: true, NO: false };

/** Reads the NCC's GeoJSON and skips rows it cannot use. Throws when the body is not a feature list, such as the error ArcGIS sends with HTTP 200. */
export function parseParkAndCycle(body: unknown): ParkAndCycleLot[] {
  // Built here and not at module level, so the browser bundle, which only needs `seasonStatus`, can drop zod.
  const text = z.string().nullish().transform((value) => value?.trim() ?? '');
  const row = z.object({
    geometry: z.object({ coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)], z.number()) }),
    properties: z.object({
      OBJECTID: z.number().int(),
      NUMBER_: text,
      NAME_EN: text,
      NAME_FR: text,
      CAPACITY: z.number().nullish(),
      SEASON: text,
      FEE: text,
    }),
  });
  const { features } = z.object({ features: z.array(z.unknown()) }).parse(body);
  return features.flatMap((feature): ParkAndCycleLot[] => {
    const parsed = row.safeParse(feature);
    if (!parsed.success) return [];
    const { geometry, properties } = parsed.data;
    const en = properties.NAME_EN || properties.NAME_FR;
    const fr = properties.NAME_FR || properties.NAME_EN;
    if (!en) return [];
    // Several lots share one name, and only the lot number tells them apart.
    const suffix = properties.NUMBER_ ? ` (P${properties.NUMBER_})` : '';
    const [longitude, latitude] = geometry.coordinates;
    return [
      {
        id: properties.OBJECTID,
        name: { en: en + suffix, fr: fr + suffix },
        latitude,
        longitude,
        capacity: properties.CAPACITY && properties.CAPACITY > 0 ? properties.CAPACITY : null,
        season: SEASONS[properties.SEASON] ?? 'unknown',
        paid: FEES[properties.FEE] ?? null,
      },
    ];
  });
}

/** `ottawaTime` is ISO text on Ottawa's clock, as `ottawaNow` gives it. Summer lots count as closed from November 15 through April 30. */
export function seasonStatus(season: Season, ottawaTime: string): SeasonStatus {
  if (season !== 'summer') return season;
  const monthDay = ottawaTime.slice(5, 10);
  return monthDay >= '11-15' || monthDay <= '04-30' ? 'summer-closed' : 'summer-open';
}
