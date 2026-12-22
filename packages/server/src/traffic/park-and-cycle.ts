import * as z from 'zod/v4';
import type { ParkAndCycleLot, Season } from '../park-and-cycle.ts';
import { type WinterPage, winterPageLot } from './ncc-winter-page.ts';

export const PARK_AND_CYCLE_URL = `https://services2.arcgis.com/WLyMuW006nKOfa5Z/arcgis/rest/services/NCC_Parking_Open_Portal/FeatureServer/0/query?${new URLSearchParams({
  where: "PARK_CYCLE='Y'",
  outFields: 'OBJECTID,NUMBER_,NAME_EN,NAME_FR,CAPACITY,SEASON,FEE,PORTFOLIO',
  outSR: '4326',
  f: 'geojson',
})}`;

const SEASONS: Partial<Record<string, Season>> = { ALL: 'year-round', SUM: 'summer' };
const FEES: Partial<Record<string, boolean>> = { YES: true, NO: false };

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
    PORTFOLIO: text,
  }),
});

/** Throws when the body is not a feature list, such as the error ArcGIS sends with HTTP 200. */
export function parseParkAndCycle(body: unknown, winterPage: WinterPage | null = null): ParkAndCycleLot[] {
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
    // Some names, such as "Visitor Centre", only make sense inside the park.
    const inGatineauPark = properties.PORTFOLIO === 'GATINEAU PARK';
    const [longitude, latitude] = geometry.coordinates;
    const onPage = winterPage && winterPageLot(winterPage, { name: en, number: properties.NUMBER_, portfolio: properties.PORTFOLIO });
    return [
      {
        id: properties.OBJECTID,
        name: {
          en: en + suffix + (inGatineauPark && !en.includes('Gatineau') ? ' (Gatineau Park)' : ''),
          fr: fr + suffix + (inGatineauPark && !fr.includes('Gatineau') ? ' (parc de la Gatineau)' : ''),
        },
        latitude,
        longitude,
        capacity: onPage?.capacity || (properties.CAPACITY && properties.CAPACITY > 0 ? properties.CAPACITY : null),
        season: onPage?.season ?? SEASONS[properties.SEASON] ?? 'unknown',
        paid: onPage?.paid ?? FEES[properties.FEE] ?? null,
      },
    ];
  });
}
