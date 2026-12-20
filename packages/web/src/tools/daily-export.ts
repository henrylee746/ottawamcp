import { exportFileName, formatGtfsDate, parseIsoDate, yesterdayIn } from '@ottawamcp/server';
import { waitSecondsForDailyExport } from './rate-limit.ts';

/** The CSV of one service date, as YYYYMMDD, or null when nothing was recorded. */
export type DailyCsv = (date: number) => string | null;

type ExportFailure = { readonly code: 'RATE_LIMITED' | 'INVALID_INPUT' | 'NOT_FOUND' | 'INTERNAL'; readonly message: string };

const TIMEZONE = 'America/Toronto';

const fail = (status: number, error: ExportFailure, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { 'cache-control': 'no-store', ...headers } });

/** Answers `?date=YYYY-MM-DD`, yesterday in Ottawa when left out, with that day's route-by-hour CSV, or `{ error: { code, message } }`. */
export function handleDailyReliability(request: Request, csvOf: DailyCsv, now = Temporal.Now.instant()): Response {
  const wait = waitSecondsForDailyExport(request);
  if (wait > 0) return fail(429, { code: 'RATE_LIMITED', message: `Retry in ${wait} s.` }, { 'retry-after': String(wait) });
  const asked = new URL(request.url).searchParams.get('date');
  const date = asked === null ? yesterdayIn(now, TIMEZONE) : parseIsoDate(asked);
  if (date === null) return fail(400, { code: 'INVALID_INPUT', message: `date: "${asked}" is not a date. Use YYYY-MM-DD.` });
  let csv: string | null;
  try {
    csv = csvOf(date);
  } catch (error) {
    console.error('ottawamcp reliability export failed:', error);
    return fail(500, { code: 'INTERNAL', message: 'The reliability history could not be read. See the server log.' });
  }
  if (csv === null) return fail(404, { code: 'NOT_FOUND', message: `Nothing was recorded on ${formatGtfsDate(date)}.` });
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${exportFileName(date)}"`,
      'cache-control': 'no-store',
    },
  });
}
