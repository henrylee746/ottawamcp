import * as z from 'zod/v4';
import { closestOnLine, type LatLon } from '../geo.ts';
import type { Schedule } from '../schedule/schedule.ts';
import { EventTimingSchema, EventTypeSchema, PrioritySchema, type RoadEvent, timingDuring } from '../traffic/events.ts';
import type { TrafficFeeds } from '../traffic/feeds.ts';
import { originOutput, originPoint, placeInput, resolveOrigin } from './place.ts';

export const roadEventsInput = z.object({
  ...placeInput,
  radius_m: z
    .number()
    .int()
    .min(50)
    .max(50_000)
    .default(2000)
    .describe('With a location, only events within this many metres. Ignored without one.'),
  type: EventTypeSchema.optional().describe('Only this kind of event.'),
  language: z.enum(['en', 'fr']).default('en').describe('Language of headlines and messages.'),
  limit: z.number().int().min(1).max(200).default(10).describe('Maximum number of events to return.'),
});

export const roadEventsOutput = z.object({
  origin: originOutput,
  radius_m: z.number().nullable(),
  active_total: z.number().int().describe('Active events in the whole city feed, before filtering.'),
  skipped_malformed: z.number().int().describe('Feed entries that could not be read and were left out.'),
  events: z.array(
    z.object({
      id: z.number().int(),
      type: EventTypeSchema,
      priority: PrioritySchema,
      headline: z.string(),
      message: z.string(),
      main_street: z.string().nullable(),
      cross_streets: z.array(z.string()),
      lanes: z.string().nullable(),
      schedule: z.array(z.object({ start: z.string(), end: z.string().nullable() })),
      timing: EventTimingSchema.describe(
        'At this moment. in_effect: within its scheduled dates, and inside a daily clock when the message states one. part_time: within its dates, but the work happens only at certain ' +
          'hours or on and off; the message may say when. not_in_effect: outside its dates. unknown: no schedule published.',
      ),
      latitude: z.number().nullable(),
      longitude: z.number().nullable(),
      distance_m: z.number().int().nullable(),
      updated: z.string(),
    }),
  ),
});

export type RoadEventsResult = z.infer<typeof roadEventsOutput>;

export const roadEventsDescription =
  'Active road events in Ottawa from the City of Ottawa traffic feed: construction, special events and incidents, ' +
  'with headline, message, streets, lane impact and schedule. The City lists some events as active before their ' +
  'scheduled window, so check timing before saying a road is affected right now. Give a stop_code (from find_stop) or latitude and ' +
  'longitude to get events within radius_m, nearest first; without a location, returns city-wide events, highest ' +
  'priority first. Reflects what the City has published (refreshed about every minute); it does not include OC ' +
  'Transpo detours or traffic speed.';

const PRIORITY_RANK = { HIGH: 0, MEDIUM: 1, LOW: 2, UNKNOWN: 3 } as const;

type Located = { event: RoadEvent; point: LatLon | null; distance: number | null };

function locate(event: RoadEvent, from: LatLon | null): Located {
  if (!from) return { event, point: event.points[0] ?? null, distance: null };
  const parts = event.parts.length > 0 ? event.parts : event.points.length > 0 ? [event.points] : [];
  let best: { point: LatLon; distance: number } | null = null;
  for (const part of parts) {
    const closest = closestOnLine(from, part);
    if (closest !== null && (best === null || closest.distance < best.distance)) best = closest;
  }
  return best === null ? { event, point: null, distance: null } : { event, point: best.point, distance: best.distance };
}

export async function roadEvents(
  deps: { schedule: Schedule | null; traffic: TrafficFeeds; now: Temporal.Instant },
  input: z.output<typeof roadEventsInput>,
): Promise<RoadEventsResult> {
  const origin = resolveOrigin(deps.schedule, input);
  const feed = await deps.traffic.roadEvents(input.language);
  const active = feed.events.filter((event) => event.status === 'ACTIVE');
  const from = origin ? originPoint(origin) : null;
  const located = active
    .filter((event) => input.type === undefined || event.type === input.type)
    .map((event) => locate(event, from))
    .filter((entry) => from === null || (entry.distance !== null && entry.distance <= input.radius_m))
    .sort((a, b) =>
      a.distance !== null && b.distance !== null
        ? a.distance - b.distance
        : PRIORITY_RANK[a.event.priority] - PRIORITY_RANK[b.event.priority] || b.event.updated.localeCompare(a.event.updated),
    );
  return {
    origin,
    radius_m: origin ? input.radius_m : null,
    active_total: active.length,
    skipped_malformed: feed.skipped,
    events: located.slice(0, input.limit).map(({ event, point, distance }) => ({
      id: event.id,
      type: event.type,
      priority: event.priority,
      headline: event.headline,
      message: event.message,
      main_street: event.mainStreet,
      cross_streets: [...event.crossStreets],
      lanes: event.lanes,
      schedule: event.schedule.map((entry) => ({ ...entry })),
      timing: timingDuring(event, deps.now, deps.now),
      latitude: point?.lat ?? null,
      longitude: point?.lon ?? null,
      distance_m: distance === null ? null : Math.round(distance),
      updated: event.updated,
    })),
  };
}

export function roadEventsText(result: RoadEventsResult): string {
  const where = result.origin
    ? ` within ${result.radius_m} m of ${result.origin.stop_name ?? `${result.origin.latitude}, ${result.origin.longitude}`}`
    : ' in Ottawa';
  if (result.events.length === 0) return `No active road events${where}.`;
  const lines = result.events.map((event) => {
    const distance = event.distance_m === null ? '' : ` (${event.distance_m} m)`;
    const timing = { in_effect: '', unknown: '', part_time: ', at certain hours only', not_in_effect: ', NOT in effect right now' }[event.timing];
    return `[${event.type} ${event.priority}${timing}] ${event.headline}${distance}: ${event.message}`;
  });
  return [`Active road events${where}:`, ...lines].join('\n');
}
