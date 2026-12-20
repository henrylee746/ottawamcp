/** A service day from the address bar, or null when it is missing or not YYYY-MM-DD. */
export function readServiceDate(value: string | string[] | undefined): string | null {
  const text = Array.isArray(value) ? value[0] : value;
  return text !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

/** "08:05", or "8 h 05" in French. */
export function clockHm(hm: string, language: 'en' | 'fr'): string {
  const hour = hm.slice(0, 2);
  const minute = hm.slice(3, 5);
  return language === 'fr' ? `${Number(hour)}\u00a0h\u00a0${minute}` : `${hour}:${minute}`;
}

export type HourTimes = {
  hour: string;
  times: string[];
};

export type ScheduleSummary = {
  first: string | null;
  last: string | null;
  count: number;
  frequencyMinutes: number | null;
  byHour: HourTimes[];
};

function toMinutes(hm: string): number {
  return Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function summarizeScheduleTimes(times: readonly string[]): ScheduleSummary {
  if (times.length === 0) {
    return { first: null, last: null, count: 0, frequencyMinutes: null, byHour: [] };
  }

  const gaps: number[] = [];
  const byHour: HourTimes[] = [];
  let prev: number | null = null;

  for (const time of times) {
    let minutes = toMinutes(time);
    if (prev !== null) {
      while (minutes < prev) minutes += 1440;
      const gap = minutes - prev;
      if (gap > 0) gaps.push(gap);
    }
    prev = minutes;

    const hour = time.slice(0, 2);
    const current = byHour[byHour.length - 1];
    if (current && current.hour === hour) {
      current.times.push(time);
    } else {
      byHour.push({ hour, times: [time] });
    }
  }

  return {
    first: times[0]!,
    last: times[times.length - 1]!,
    count: times.length,
    frequencyMinutes: gaps.length > 0 ? Math.round(median(gaps)) : null,
    byHour,
  };
}
