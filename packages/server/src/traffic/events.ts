import * as z from 'zod/v4';
import type { LatLon } from '../geo.ts';
import { ottawaTime } from './ottawa-time.ts';

export const EventTypeSchema = z.enum(['CONSTRUCTION', 'SPECIAL_EVENT', 'INCIDENT']);
export const PrioritySchema = z.enum(['LOW', 'MEDIUM', 'HIGH', 'UNKNOWN']);

export const EventTimingSchema = z.enum(['in_effect', 'part_time', 'not_in_effect', 'unknown']);
export type EventTiming = z.infer<typeof EventTimingSchema>;

/** The one way of travel a closure names. Null when the City names both ways or neither. */
export type TravelDirection = 'east' | 'west' | 'north' | 'south';

/** A daily clock from the City's own wording, in minutes from local midnight, inclusive. */
export type DailyHours = { readonly start: number; readonly end: number };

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
  readonly direction: TravelDirection | null;
  readonly dailyHours: DailyHours | null;
  /** Disconnected geometry parts (lines, rings, or points), preserving part boundaries for MultiLineString/MultiPoint. */
  readonly parts: readonly (readonly LatLon[])[];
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
  direction: optionalText,
  schedule: z
    .array(z.object({ startDateTime: ottawaTime, endDateTime: ottawaTime.nullish() }))
    .nullish()
    .transform((entries) => entries ?? []),
  geodata: z.object({ type: z.string(), coordinates: z.string().nullable() }),
  updated: ottawaTime,
});

const RawFeed = z.object({ events: z.array(z.unknown()) });

function toPoint(node: unknown): LatLon | null {
  if (!Array.isArray(node) || node.length < 2) return null;
  const [lon, lat] = node;
  return typeof lon === 'number' && typeof lat === 'number' ? { lat, lon } : null;
}

function toLine(node: unknown): LatLon[] {
  if (!Array.isArray(node)) return [];
  const line: LatLon[] = [];
  for (const item of node) {
    const point = toPoint(item);
    if (point !== null) line.push(point);
  }
  return line;
}

/** Collects disconnected geometry parts from GeoJSON coordinates without bridging across separate parts. */
function geometryParts(type: string, coordinates: string | null): LatLon[][] {
  if (coordinates === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(coordinates);
  } catch {
    return [];
  }
  switch (type.toUpperCase()) {
    case 'POINT': {
      const point = toPoint(parsed);
      return point === null ? [] : [[point]];
    }
    case 'MULTIPOINT':
      return toLine(parsed).map((point) => [point]);
    case 'LINESTRING': {
      const line = toLine(parsed);
      return line.length > 0 ? [line] : [];
    }
    case 'MULTILINESTRING':
    case 'POLYGON':
      return Array.isArray(parsed) ? parsed.map(toLine).filter((line) => line.length > 0) : [];
    case 'MULTIPOLYGON':
      return Array.isArray(parsed)
        ? parsed.flatMap((poly) => (Array.isArray(poly) ? poly.map(toLine).filter((line) => line.length > 0) : []))
        : [];
    default: {
      const found: LatLon[] = [];
      const visit = (node: unknown): void => {
        if (!Array.isArray(node)) return;
        const point = toPoint(node);
        if (point !== null) {
          found.push(point);
          return;
        }
        node.forEach(visit);
      };
      visit(parsed);
      return found.length > 0 ? [found] : [];
    }
  }
}

/** Parses the City feed. A malformed event is skipped and counted; it never drops the rest. */
export function parseRoadEvents(json: unknown): RoadEventFeed {
  const feed = RawFeed.parse(json);
  const events: RoadEvent[] = [];
  for (const item of feed.events) {
    const parsed = RawEvent.safeParse(item);
    if (!parsed.success) continue;
    const raw = parsed.data;
    const parts = geometryParts(raw.geodata.type, raw.geodata.coordinates);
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
      direction: readDirection(raw.direction, `${raw.headline} ${raw.message} ${raw.lanes ?? ''}`),
      dailyHours: readDailyHours(`${raw.headline} ${raw.message}`),
      parts,
      points: parts.flat(),
      updated: raw.updated,
    });
  }
  return { events, skipped: feed.events.length - events.length };
}

/**
 * Words the City uses, in either language, for work that stops and starts inside its published dates
 * without naming the clock. A stated clock such as "between 8:00am and 5:00pm" is `dailyHours` instead.
 */
const PART_TIME =
  /\b(nightly|overnight|daily|off-peak|periodic|intermittent)\b|nocturne|de nuit|quotidien|hors[- ]pointe|périodique|intermittent/i;

const BOTH_WAYS =
  /\b(each direction|both directions|toutes les directions|les deux sens|dans les deux sens|chaque direction)\b/i;

const NAMED_DIRECTION: readonly { readonly pattern: RegExp; readonly direction: TravelDirection }[] = [
  { pattern: /\b(?:eastbound|e\/b|direction est)\b/i, direction: 'east' },
  { pattern: /\b(?:westbound|w\/b|direction ouest)\b/i, direction: 'west' },
  { pattern: /\b(?:northbound|n\/b|direction nord)\b/i, direction: 'north' },
  { pattern: /\b(?:southbound|s\/b|direction sud)\b/i, direction: 'south' },
];

const EN_CLOCK = /\bbetween\s+(\d{1,2})(?::(\d{2}))?\s*([ap]m)\s+and\s+(\d{1,2})(?::(\d{2}))?\s*([ap]m)\b/i;
const FR_CLOCK = /\bentre\s+(\d{1,2})\s*h\s*(\d{2})?\s+et\s+(\d{1,2})\s*h\s*(\d{2})?\b/i;

const OTTAWA = 'America/Toronto';

function namedDirection(value: string | null): TravelDirection | null {
  if (value === null) return null;
  const matched = NAMED_DIRECTION.filter(({ pattern }) => pattern.test(value));
  return matched.length === 1 ? matched[0]!.direction : null;
}

/** "Each direction" wins over a one-way token. The field is read before the prose. */
function readDirection(field: string | null, text: string): TravelDirection | null {
  if (BOTH_WAYS.test(`${field ?? ''} ${text}`)) return null;
  return namedDirection(field) ?? namedDirection(text);
}

function clock12(hour: string, minute: string | undefined, ampm: string): number {
  const onClock = Number(hour) % 12;
  return (onClock + (ampm.toLowerCase().startsWith('p') ? 12 : 0)) * 60 + Number(minute ?? 0);
}

function clock24(hour: string, minute: string | undefined): number {
  return Number(hour) * 60 + Number(minute ?? 0);
}

function readDailyHours(text: string): DailyHours | null {
  const english = EN_CLOCK.exec(text);
  if (english) return { start: clock12(english[1]!, english[2], english[3]!), end: clock12(english[4]!, english[5], english[6]!) };
  const french = FR_CLOCK.exec(text);
  if (french) return { start: clock24(french[1]!, french[2]), end: clock24(french[3]!, french[4]) };
  return null;
}

type ClockFit = 'inside' | 'partial' | 'outside';

function minuteOf(time: Temporal.ZonedDateTime): number {
  return time.hour * 60 + time.minute;
}

/** Inclusive ranges on one local day. An overnight clock is two ranges. */
function hourRanges(hours: DailyHours): readonly (readonly [number, number])[] {
  return hours.end >= hours.start ? [[hours.start, hours.end]] : [[hours.start, 24 * 60], [0, hours.end]];
}

function minuteInside(minute: number, hours: DailyHours): boolean {
  return hourRanges(hours).some(([start, end]) => minute >= start && minute <= end);
}

/**
 * How [from, to] sits in the daily clock. A zero-length interval is that instant.
 * A ride that only partly meets the clock is `partial`.
 */
function clockFit(hours: DailyHours, from: Temporal.Instant, to: Temporal.Instant): ClockFit {
  if (Temporal.Instant.compare(from, to) === 0) return minuteInside(minuteOf(from.toZonedDateTimeISO(OTTAWA)), hours) ? 'inside' : 'outside';
  let cursor = from.toZonedDateTimeISO(OTTAWA);
  const end = to.toZonedDateTimeISO(OTTAWA);
  let sawInside = false;
  let sawOutside = false;
  while (Temporal.ZonedDateTime.compare(cursor, end) < 0) {
    const midnight = cursor.toPlainDate().add({ days: 1 }).toZonedDateTime(OTTAWA);
    const sliceEnd = Temporal.ZonedDateTime.compare(midnight, end) < 0 ? midnight : end;
    const startMinute = minuteOf(cursor);
    const endMinute = Temporal.PlainDate.compare(cursor.toPlainDate(), sliceEnd.toPlainDate()) === 0 ? minuteOf(sliceEnd) : 24 * 60;
    const covered = hourRanges(hours).some(([start, finish]) => startMinute >= start && endMinute <= finish);
    const meets = hourRanges(hours).some(([start, finish]) => startMinute <= finish && endMinute >= start);
    if (covered) sawInside = true;
    else if (meets) {
      sawInside = true;
      sawOutside = true;
    } else sawOutside = true;
    cursor = sliceEnd;
  }
  if (sawInside && sawOutside) return 'partial';
  return sawInside ? 'inside' : 'outside';
}

/**
 * Whether `event` applies at some moment in [from, to]. The schedule gives only the first and last moment
 * of part-time work, so being inside it does not mean that work is under way. A daily clock in the message does.
 */
export function timingDuring(event: RoadEvent, from: Temporal.Instant, to: Temporal.Instant): EventTiming {
  const overlaps = event.schedule.some(
    ({ start, end }) => Temporal.Instant.compare(start, to) <= 0 && (end === null || Temporal.Instant.compare(from, end) <= 0),
  );
  if (event.schedule.length > 0 && !overlaps) return 'not_in_effect';
  const clock = event.dailyHours === null ? null : clockFit(event.dailyHours, from, to);
  if (clock === 'outside') return 'not_in_effect';
  if (event.dailyHours === null && (PART_TIME.test(event.headline) || PART_TIME.test(event.message))) return 'part_time';
  if (clock === 'partial') return 'part_time';
  return overlaps || clock === 'inside' ? 'in_effect' : 'unknown';
}
