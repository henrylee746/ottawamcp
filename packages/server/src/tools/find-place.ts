import * as z from 'zod/v4';
import type { PlaceSearch } from '../places/place-index.ts';

export const findPlaceInput = z.object({
  query: z
    .string()
    .trim()
    .min(2)
    .max(200)
    .describe('An Ottawa or Gatineau street address, landmark or neighbourhood, e.g. "110 Laurier Ave W" or "Carleton University". Spell it as written on a sign: misspellings and postal codes are not found.'),
  language: z.enum(['en', 'fr']).default('en').describe('Language of returned place names and addresses.'),
  limit: z.number().int().min(1).max(10).default(5).describe('Maximum number of places to return.'),
});

export const findPlaceOutput = z.object({
  places: z.array(
    z.object({
      name: z.string(),
      address: z.string().nullable(),
      latitude: z.number(),
      longitude: z.number(),
      name_en: z.string().optional(),
      name_fr: z.string().optional(),
    }),
  ),
});

export type FindPlaceResult = z.infer<typeof findPlaceOutput>;

export const findPlaceDescription =
  'Find an Ottawa or Gatineau street address, landmark or neighbourhood and return its latitude and ' +
  'longitude for commute_advice, road_events or park_and_ride. For OC Transpo stops or stations, use find_stop instead.';

export async function findPlace(
  deps: { places: PlaceSearch },
  input: z.output<typeof findPlaceInput>,
): Promise<FindPlaceResult> {
  const results = await deps.places.search(input.query, { language: input.language, limit: input.limit });
  return {
    places: results.map((place) => ({
      name: place.name,
      address: place.address,
      latitude: place.latitude,
      longitude: place.longitude,
      ...(place.nameEn ? { name_en: place.nameEn } : {}),
      ...(place.nameFr ? { name_fr: place.nameFr } : {}),
    })),
  };
}

export function findPlaceText(result: FindPlaceResult): string {
  if (result.places.length === 0) return 'No places matched.';
  return result.places
    .map((place) => `${place.name}${place.address ? `, ${place.address}` : ''} (${place.latitude}, ${place.longitude})`)
    .join('\n');
}
