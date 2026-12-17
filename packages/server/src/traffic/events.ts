import * as z from 'zod/v4';
import type { LatLon } from '../geo.ts';
import { ottawaTime } from './ottawa-time.ts';

export const EventTypeSchema = z.enum(['CONSTRUCTION', 'SPECIAL_EVENT', 'INCIDENT']);
export const PrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'UNKNOWN']);

export const EventTimingSchema = z.enum(['in_effect', 'part_time', 'not_in_effect', 'unknown']);
export type EventTiming = z.infer<typeof EventTimingSchema>;

export type RoadEvent = {
  readonly id: number;
  readonly type: z.infer<typeof EventTypeSchema>;
  readonly status: string;
  readonly priority: z.infer<typeof PrioritySchema>;
  readonly headline: string;
  readonly message: string;
  readonly mainStreet: string | null;
  readonly crossStreets: readonly string[];
  readonly lanes: string | null;
  readonly schedule: readonly { start: string; end: string | null }[];
  /** Every vertex of the event geometry. Empty when the City published none or it is unreadable. */
  readonly points: readonly LatLon[];
  readonly updated: string;
};

export type RoadEventFeed = { readonly events: readonly RoadEvent[]; readonly skipped: number };

const optionalText = z
  .string()
  .nullish()
  .transform((value) => (value?.trim() ? value.trim() : null));

const RawEvent = z.object({
  id: z.number().int(),
  eventType: EventTypeSchema,
  status: z.string(),
  priority: PrioritySchema.nullish().transform((value) => value ?? 'UNKNOWN'),
  headline: z.string(),
  message: z.string(),
  mainStreet: optionalText,
  crossStreet1: optionalText,
  crossStreet2: optionalText,
  lanes: optionalText,
  schedule: z
    .array(z.object({ startDateTime: ottawaTime, endDateTime: ottawaTime.nullish() }))
    .nullish()
    .transform((entries) => entries ?? []),
  geodata: z.object({ type: z.string(), coordinates: z.string().nullable() }),
  updated: ottawaTime,
});

const RawFeed = z.object({ events: z.array(z.unknown()) });

/** Collects every [lon, lat] pair from a coordinates string such as "[-75.7, 45.4]" or "[[...],[...]]". */
function vertices(coordinates: string | null): LatLon[] {
  if (coordinates === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(coordinates);
  } catch {
    return [];
  }
  const found: LatLon[] = [];
  const visit = (node: unknown): void => {
    if (!Array.isArray(node)) return;
    const [lon, lat] = node;
    if (node.length >= 2 && typeof lon === 'number' && typeof lat === 'number') {
      found.push({ lat, lon });
      return;
    }
    node.forEach(visit);
  };
  visit(parsed);
  return found;
}

/** Parses the City feed. A malformed event is skipped and counted; it never drops the rest. */
export function parseRoadEvents(json: unknown): RoadEventFeed {
  const feed = RawFeed.parse(json);
  const events: RoadEvent[] = [];
  for (const item of feed.events) {
    const parsed = RawEvent.safeParse(item);
    if (!parsed.success) continue;
    const raw = parsed.data;
    events.push({
      id: raw.id,
      type: raw.eventType,
      status: raw.status,
      priority: raw.priority,
      headline: raw.headline,
      message: raw.message,
      mainStreet: raw.mainStreet,
      crossStreets: [raw.crossStreet1, raw.crossStreet2].filter((street) => street !== null),
      lanes: raw.lanes,
      schedule: raw.schedule.map((entry) => ({ start: entry.startDateTime, end: entry.endDateTime ?? null })),
      points: vertices(raw.geodata.coordinates),
      updated: raw.updated,
    });
  }
  return { events, skipped: feed.events.length - events.length };
}

/**
 * Words the City uses, in either language, for work that stops and starts inside its published dates:
 * "nightly", "off-peak", "periodic", "between 8:00am and 5:00pm".
 */
const PART_TIME =
  /\b(nightly|overnight|daily|off-peak|periodic|intermittent)\b|between \d{1,2}(:\d\d)? ?[ap]m|nocturne|de nuit|quotidien|hors[- ]pointe|périodique|intermittent|entre \d{1,2} ?h/i;

/**
 * Whether `event` applies at some moment in [from, to]. The schedule gives only the first and last moment
 * of part-time work, so being inside it does not mean that work is under way.
 */
export function timingDuring(event: RoadEvent, from: Temporal.Instant, to: Temporal.Instant): EventTiming {
  const overlaps = event.schedule.some(
    ({ start, end }) => Temporal.Instant.compare(start, to) <= 0 && (end === null || Temporal.Instant.compare(from, end) <= 0),
  );
  if (event.schedule.length > 0 && !overlaps) return 'not_in_effect';
  if (PART_TIME.test(event.headline) || PART_TIME.test(event.message)) return 'part_time';
  return overlaps ? 'in_effect' : 'unknown';
}
