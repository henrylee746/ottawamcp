import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import type { LatLon } from '../geo.ts';
import type { Schedule } from '../schedule/schedule.ts';
import { StopCodeSchema } from '../schedule/stop-code.ts';
import { requireSchedule } from './require-schedule.ts';

export const placeInput = {
  stop_code: StopCodeSchema.optional().describe('Search around this 4-digit OC Transpo stop code (from find_stop).'),
  latitude: z.number().min(-90).max(90).optional().describe('Search around this point. Requires longitude.'),
  longitude: z.number().min(-180).max(180).optional().describe('Search around this point. Requires latitude.'),
};

export const originOutput = z
  .object({
    latitude: z.number(),
    longitude: z.number(),
    stop_code: z.string().nullable(),
    stop_name: z.string().nullable(),
  })
  .nullable()
  .describe('The point results are measured from, or null when no location was given.');

export type Origin = z.infer<typeof originOutput>;

type PlaceFields = { stop_code?: z.infer<typeof StopCodeSchema> | undefined; latitude?: number | undefined; longitude?: number | undefined };

export function resolveOrigin(schedule: Schedule | null, input: PlaceFields): Origin {
  const { stop_code: code, latitude, longitude } = input;
  const hasPoint = latitude !== undefined || longitude !== undefined;
  if (code !== undefined && hasPoint) {
    throw new ToolError('INVALID_INPUT', 'Give either stop_code or latitude and longitude, not both.');
  }
  if (code !== undefined) {
    const stop = requireSchedule(schedule).stop(code);
    if (!stop) throw new ToolError('UNKNOWN_STOP', `No OC Transpo stop has code ${code}. Use find_stop to look it up.`);
    return { latitude: stop.location.lat, longitude: stop.location.lon, stop_code: stop.code, stop_name: stop.name };
  }
  if (!hasPoint) return null;
  if (latitude === undefined || longitude === undefined) {
    throw new ToolError('INVALID_INPUT', 'latitude and longitude must be given together.');
  }
  return { latitude, longitude, stop_code: null, stop_name: null };
}

export function originPoint(origin: NonNullable<Origin>): LatLon {
  return { lat: origin.latitude, lon: origin.longitude };
}
