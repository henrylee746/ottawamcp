import type { ScheduledTrain } from '@ottawamcp/server';
import type { TrainsReply } from '../trains.ts';
import type { ToolFailure } from './caller.ts';
import { waitSeconds } from './rate-limit.ts';

const reply = (body: TrainsReply, status: number, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });
const fail = (status: number, error: ToolFailure, headers: Record<string, string> = {}) => reply({ ok: false, error }, status, headers);

/** `readTrains` gives null when there is no timetable. */
export async function handleTrains(request: Request, readTrains: () => Promise<readonly ScheduledTrain[] | null>): Promise<Response> {
  const wait = waitSeconds(request);
  if (wait > 0) return fail(429, { code: 'RATE_LIMITED', message: `Retry in ${wait} s.` }, { 'retry-after': String(wait) });
  try {
    const trains = await readTrains();
    return trains ? reply({ ok: true, trains }, 200) : fail(503, { code: 'NO_DATABASE', message: 'The timetable has not been built yet.' });
  } catch (error) {
    console.error('O-Train positions failed', error);
    return fail(500, { code: 'INTERNAL', message: 'The timetable could not be read. See the server log.' });
  }
}
