import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Agency } from '../schedule/agency.ts';
import { type DayType, type ReliabilityHistory } from './history.ts';
import { summariseDelays } from './stats.ts';

export const DAILY_CSV_HEADER = 'agency,route,hour,day_type,observations,trips,on_time_share,late_share,median_delay_seconds,p90_delay_seconds';

/** One agency and route in one hour of one service date. Unlike the reliability tool, no threshold applies: a row is what that day recorded. */
export type DailyReliabilityRow = {
  readonly agency: Agency;
  readonly route: string;
  readonly hour: number;
  readonly dayType: DayType;
  readonly observations: number;
  readonly trips: number;
  /** 0 to 1, to 3 decimals. */
  readonly onTimeShare: number;
  readonly lateShare: number;
  readonly medianDelaySeconds: number;
  readonly p90DelaySeconds: number;
};

const round = (share: number) => Math.round(share * 1000) / 1000;

/** Every agency, route and hour recorded on `date`, as YYYYMMDD, ordered by agency, route number then hour. */
export function dailyReliabilityRows(history: ReliabilityHistory, date: number): DailyReliabilityRow[] {
  return history.dailyBuckets(date).flatMap(({ agency, route, hour, dayType, delays, trips }) => {
    const summary = summariseDelays(delays);
    if (!summary) return [];
    return [
      {
        agency,
        route,
        hour,
        dayType,
        observations: summary.n,
        trips,
        onTimeShare: round(summary.onTime),
        lateShare: round(summary.late),
        medianDelaySeconds: summary.median,
        p90DelaySeconds: summary.p90,
      },
    ];
  });
}

const cell = (value: string | number) => {
  const text = String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

function csvOf(rows: readonly DailyReliabilityRow[]): string | null {
  if (rows.length === 0) return null;
  const lines = rows.map((row) =>
    [row.agency, row.route, row.hour, row.dayType, row.observations, row.trips, row.onTimeShare, row.lateShare, row.medianDelaySeconds, row.p90DelaySeconds].map(cell).join(','),
  );
  return `${[DAILY_CSV_HEADER, ...lines].join('\n')}\n`;
}

/** The CSV of `dailyReliabilityRows`, with a header, or null when nothing was recorded that day. */
export function dailyReliabilityCsv(history: ReliabilityHistory, date: number): string | null {
  return csvOf(dailyReliabilityRows(history, date));
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `2027-03-09` as 20270309, or null for anything that is not a real calendar date in that form. */
export function parseIsoDate(value: string): number | null {
  if (!ISO_DATE.test(value)) return null;
  try {
    const { year, month, day } = Temporal.PlainDate.from(value);
    return year * 10_000 + month * 100 + day;
  } catch {
    return null;
  }
}

/** 20270309 as `2027-03-09`. */
export function formatGtfsDate(date: number): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(date / 10_000)}-${pad(Math.floor(date / 100) % 100)}-${pad(date % 100)}`;
}

/** The service date before the one `now` falls on in `timezone`, as YYYYMMDD. */
export function yesterdayIn(now: Temporal.Instant, timezone: string): number {
  const { year, month, day } = now.toZonedDateTimeISO(timezone).toPlainDate().subtract({ days: 1 });
  return year * 10_000 + month * 100 + day;
}

export const exportFileName = (date: number) => `reliability-${formatGtfsDate(date)}.csv`;
const EXPORT_FILE = /^reliability-(\d{4})-(\d{2})-(\d{2})\.csv$/;

/**
 * Writes the CSV of `date` to `dir`, once. A file already there is kept without reading the history, so calling it again
 * is cheap. Nothing is written for a date with no observations. The file appears whole or not at all.
 */
export function writeDailyReliabilityExport(history: ReliabilityHistory, dir: string, date: number): { readonly written: boolean; readonly path: string; readonly rows: number } {
  const path = join(dir, exportFileName(date));
  if (existsSync(path)) return { written: false, path, rows: 0 };
  const rows = dailyReliabilityRows(history, date);
  const csv = csvOf(rows);
  if (csv === null) return { written: false, path, rows: 0 };
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${path}.tmp`, csv);
  renameSync(`${path}.tmp`, path);
  return { written: true, path, rows: rows.length };
}

/** Deletes the exports in `dir` of service dates before `beforeDate`, as YYYYMMDD. Returns how many went. */
export function pruneDailyExports(dir: string, beforeDate: number): number {
  if (!existsSync(dir)) return 0;
  let pruned = 0;
  for (const name of readdirSync(dir)) {
    const match = EXPORT_FILE.exec(name);
    if (!match || Number(match.slice(1).join('')) >= beforeDate) continue;
    rmSync(join(dir, name));
    pruned += 1;
  }
  return pruned;
}
