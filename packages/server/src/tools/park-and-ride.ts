import * as z from 'zod/v4';
import { distanceMeters } from '../geo.ts';
import type { Schedule } from '../schedule/schedule.ts';
import type { Language, TrafficFeeds } from '../traffic/feeds.ts';
import { originOutput, originPoint, placeInput, resolveOrigin } from './place.ts';

export const parkAndRideInput = z.object({
  ...placeInput,
  language: z.enum(['en', 'fr']).default('en').describe('Language of details, notes and links.'),
  limit: z.number().int().min(1).max(25).default(5).describe('Maximum number of lots to return.'),
});

export const parkAndRideOutput = z.object({
  origin: originOutput,
  occupancy: z.literal('unknown'),
  note: z.string(),
  lots: z.array(
    z.object({
      id: z.number().int(),
      name: z.string(),
      latitude: z.number(),
      longitude: z.number(),
      distance_m: z.number().int().nullable(),
      capacity: z.number().int().nullable().describe('Total spaces, not free spaces.'),
      accessible_capacity: z.number().int().nullable(),
      permits_required: z.boolean().nullable(),
      permits_available: z.boolean().nullable(),
      free_parking_available: z.boolean().nullable(),
      details: z.string().nullable(),
      notes: z.string().nullable(),
      link: z.string().nullable(),
    }),
  ),
});

export type ParkAndRideResult = z.infer<typeof parkAndRideOutput>;

export const parkAndRideDescription =
  'OC Transpo Park & Ride lots from the City of Ottawa feed: name, location, total capacity, accessible spaces, ' +
  'permit rules and directions. Give a stop_code (from find_stop) or latitude and longitude to sort nearest first. ' +
  'It does NOT know how many spaces are free right now: the feed has no live occupancy, only total capacity.';

const NO_OCCUPANCY_NOTE =
  'Capacity is the total number of spaces. The City feed has no live occupancy, so free spaces right now are unknown.';

const pick = (text: { en: string | null; fr: string | null }, language: Language) =>
  language === 'fr' ? (text.fr ?? text.en) : text.en;

export async function parkAndRide(
  deps: { schedule: Schedule | null; traffic: TrafficFeeds },
  input: z.output<typeof parkAndRideInput>,
): Promise<ParkAndRideResult> {
  const origin = resolveOrigin(deps.schedule, input);
  const feed = await deps.traffic.parkAndRides();
  const from = origin ? originPoint(origin) : null;
  const lots = feed.lots
    .map((lot) => ({ lot, distance: from ? distanceMeters(from, lot.location) : null }))
    .sort((a, b) =>
      a.distance !== null && b.distance !== null ? a.distance - b.distance : a.lot.name.localeCompare(b.lot.name),
    );
  return {
    origin,
    occupancy: 'unknown',
    note: NO_OCCUPANCY_NOTE,
    lots: lots.slice(0, input.limit).map(({ lot, distance }) => ({
      id: lot.id,
      name: lot.name,
      latitude: lot.location.lat,
      longitude: lot.location.lon,
      distance_m: distance === null ? null : Math.round(distance),
      capacity: lot.capacity,
      accessible_capacity: lot.accessibleCapacity,
      permits_required: lot.permitsRequired,
      permits_available: lot.permitsAvailable,
      free_parking_available: lot.freeParkingAvailable,
      details: pick(lot.details, input.language),
      notes: pick(lot.notes, input.language),
      link: pick(lot.link, input.language),
    })),
  };
}

export function parkAndRideText(result: ParkAndRideResult): string {
  if (result.lots.length === 0) return `No Park & Ride lots found. ${result.note}`;
  const lines = result.lots.map((lot) => {
    const distance = lot.distance_m === null ? '' : `, ${(lot.distance_m / 1000).toFixed(1)} km away`;
    const permits = lot.permits_required ? ', permits required' : '';
    return `${lot.name}: ${lot.capacity ?? '?'} spaces${permits}${distance}`;
  });
  return [...lines, result.note].join('\n');
}
