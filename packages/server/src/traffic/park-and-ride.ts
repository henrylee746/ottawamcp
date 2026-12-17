import * as z from 'zod/v4';
import type { LatLon } from '../geo.ts';

type Bilingual = { readonly en: string | null; readonly fr: string | null };

export type ParkAndRide = {
  readonly id: number;
  readonly name: string;
  readonly location: LatLon;
  readonly capacity: number | null;
  readonly accessibleCapacity: number | null;
  readonly permitsRequired: boolean | null;
  readonly permitsAvailable: boolean | null;
  readonly freeParkingAvailable: boolean | null;
  readonly details: Bilingual;
  readonly notes: Bilingual;
  readonly link: Bilingual;
};

export type ParkAndRideFeed = { readonly lots: readonly ParkAndRide[]; readonly skipped: number };

const text = z
  .string()
  .nullish()
  .transform((value) => (value?.trim() ? value.trim() : null));

const RawLot = z.object({
  id: z.number().int(),
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  capacity: z.number().int().nullish(),
  accessible_capacity: z.number().int().nullish(),
  permits_required: z.boolean().nullish(),
  permits_available: z.boolean().nullish(),
  free_parking_available: z.boolean().nullish(),
  location_details: text,
  location_details_fr: text,
  notes: text,
  notes_fr: text,
  externalLink: text,
  externalLink_fr: text,
});

const RawFeed = z.object({ park_and_rides: z.array(z.unknown()) });

export function parseParkAndRides(json: unknown): ParkAndRideFeed {
  const feed = RawFeed.parse(json);
  const lots: ParkAndRide[] = [];
  for (const item of feed.park_and_rides) {
    const parsed = RawLot.safeParse(item);
    if (!parsed.success) continue;
    const raw = parsed.data;
    lots.push({
      id: raw.id,
      name: raw.name,
      location: { lat: raw.latitude, lon: raw.longitude },
      capacity: raw.capacity ?? null,
      accessibleCapacity: raw.accessible_capacity ?? null,
      permitsRequired: raw.permits_required ?? null,
      permitsAvailable: raw.permits_available ?? null,
      freeParkingAvailable: raw.free_parking_available ?? null,
      details: { en: raw.location_details, fr: raw.location_details_fr },
      notes: { en: raw.notes, fr: raw.notes_fr },
      link: { en: raw.externalLink, fr: raw.externalLink_fr },
    });
  }
  return { lots, skipped: feed.park_and_rides.length - lots.length };
}
