/** One time axis shared by every option, and where each option's walks and rides fall on it. */

const MINUTE = 60_000;
const TICK_MINUTES = [5, 10, 15, 30, 60, 120, 180, 240, 360];
const TICK_SPACING = 50;
const CHARACTER = 8.5;
const LABEL_PADDING = 10;
const LABEL_GAP = 3;

export type RulerLeg = { readonly kind: 'walk' | 'bike' | 'ride'; readonly depart: string; readonly arrive: string; readonly route?: string };
export type RulerOption = { readonly leave_at: string; readonly arrive_at: string; readonly legs: readonly RulerLeg[] };

export type Axis = {
  readonly width: number;
  /** Pixels from the left edge for an ISO time. */
  x(iso: string | number): number;
  readonly ticks: readonly { readonly time: number; readonly x: number }[];
  /** Where the time the rider asked for is, or null when it is too far from the trips to show. */
  readonly requested: number | null;
};

const OTTAWA_PARTS = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function ottawaParts(epochMs: number): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const parts: Record<string, number> = {};
  for (const part of OTTAWA_PARTS.formatToParts(epochMs)) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return {
    year: parts['year']!,
    month: parts['month']!,
    day: parts['day']!,
    hour: parts['hour']!,
    minute: parts['minute']!,
    second: parts['second']!,
  };
}

function ottawaOffsetMs(epochMs: number): number {
  const { year, month, day, hour, minute, second } = ottawaParts(epochMs);
  return Date.UTC(year, month - 1, day, hour, minute, second) - epochMs;
}

function hourTicks(start: number, end: number, stepHours: number): number[] {
  const ticks: number[] = [];
  const first = ottawaParts(start);
  let cursor = Date.UTC(first.year, first.month - 1, first.day);
  const last = ottawaParts(end);
  const stopDay = Date.UTC(last.year, last.month - 1, last.day) + 24 * 3_600_000;
  for (; cursor <= stopDay; cursor += 24 * 3_600_000) {
    const dayDate = new Date(cursor);
    const y = dayDate.getUTCFullYear();
    const m = dayDate.getUTCMonth();
    const d = dayDate.getUTCDate();
    for (let hour = 0; hour < 24; hour += stepHours) {
      const localAsUtc = Date.UTC(y, m, d, hour, 0, 0);
      const guess = localAsUtc - ottawaOffsetMs(localAsUtc);
      const time = localAsUtc - ottawaOffsetMs(guess);
      // Skip non-existent wall-clock hours on spring-forward days.
      if (ottawaParts(time).hour !== hour) continue;
      if (time >= start && time <= end) ticks.push(time);
    }
  }
  return ticks;
}

export function axisFor(options: readonly RulerOption[], requested: string, width: number): Axis {
  const leaves = options.map((option) => Date.parse(option.leave_at));
  const arrives = options.map((option) => Date.parse(option.arrive_at));
  let start = Math.min(...leaves);
  let end = Math.max(...arrives);
  const asked = Date.parse(requested);
  const reach = (end - start) / 4;
  const showsRequested = asked >= start - reach && asked <= end + reach;
  if (showsRequested) {
    start = Math.min(start, asked);
    end = Math.max(end, asked);
  }
  const span = Math.max(end - start, MINUTE);
  const x = (time: string | number) => (((typeof time === 'number' ? time : Date.parse(time)) - start) / span) * width;

  const most = Math.max(2, Math.floor(width / TICK_SPACING));
  const step = (TICK_MINUTES.find((minutes) => span / (minutes * MINUTE) <= most) ?? 720) * MINUTE;
  // Counting from local midnight puts multi-hour ticks on even hours in Ottawa across DST transitions.
  let times: number[];
  if (step >= 60 * MINUTE) {
    times = hourTicks(start, end, step / (60 * MINUTE));
  } else {
    const midnight = Date.parse(`${options[0]!.leave_at.slice(0, 10)}T00:00:00${options[0]!.leave_at.slice(19)}`);
    times = [];
    for (let time = midnight + Math.ceil((start - midnight) / step) * step; time <= end; time += step) times.push(time);
  }
  const ticks = times.map((time) => ({ time, x: x(time) }));
  return { width, x, ticks, requested: showsRequested ? x(asked) : null };
}

export type Segment =
  | { readonly kind: 'walk' | 'bike' | 'wait'; readonly x: number; readonly width: number }
  | {
      readonly kind: 'ride';
      readonly leg: number;
      readonly x: number;
      readonly width: number;
      readonly route: string;
      /** Left edge of the route number when the ride is too short to hold it, else null. */
      readonly outside: number | null;
    };

export const labelWidth = (route: string) => Math.ceil(route.length * CHARACTER + LABEL_PADDING);

export function segmentsOf(option: RulerOption, axis: Axis): Segment[] {
  const segments: Segment[] = [];
  let previous: string | null = null;
  for (const [i, leg] of option.legs.entries()) {
    const x = axis.x(leg.depart);
    if (previous !== null && Date.parse(leg.depart) > Date.parse(previous)) {
      segments.push({ kind: 'wait', x: axis.x(previous), width: x - axis.x(previous) });
    }
    const width = axis.x(leg.arrive) - x;
    if (leg.kind === 'walk' || leg.kind === 'bike') segments.push({ kind: leg.kind, x, width });
    else {
      const route = leg.route ?? '';
      segments.push({ kind: 'ride', leg: i, x, width, route, outside: labelWidth(route) <= width ? null : x + width / 2 - labelWidth(route) / 2 });
    }
    previous = leg.arrive;
  }
  return spreadLabels(segments, axis.width);
}

/** Moves outside labels apart, and inside the strip, keeping their order. */
function spreadLabels(segments: readonly Segment[], width: number): Segment[] {
  const spread = [...segments];
  const move = (i: number, limit: (x: number, size: number) => number) => {
    const segment = spread[i]!;
    if (segment.kind !== 'ride' || segment.outside === null) return;
    spread[i] = { ...segment, outside: limit(segment.outside, labelWidth(segment.route)) };
  };
  let right = width + LABEL_GAP;
  for (let i = spread.length - 1; i >= 0; i--) {
    move(i, (x, size) => (right = Math.min(x, right - LABEL_GAP - size)));
  }
  let left = -LABEL_GAP;
  for (let i = 0; i < spread.length; i++) {
    move(i, (x, size) => {
      const placed = Math.max(x, left + LABEL_GAP);
      left = placed + size;
      return placed;
    });
  }
  return spread;
}
