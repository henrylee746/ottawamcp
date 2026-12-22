import type { ParkAndCycleLot } from '@ottawamcp/server/park-and-cycle';
import type { ToolFailure } from './caller.ts';
import { waitSeconds } from './rate-limit.ts';

export type ParkAndCycleReply = { readonly ok: true; readonly lots: readonly ParkAndCycleLot[] } | { readonly ok: false; readonly error: ToolFailure };

const reply = (body: ParkAndCycleReply, status: number, headers: Record<string, string>) => Response.json(body, { status, headers });
const fail = (status: number, error: ToolFailure, headers: Record<string, string> = {}) => reply({ ok: false, error }, status, { 'cache-control': 'no-store', ...headers });

export async function handleParkAndCycle(request: Request, readLots: () => Promise<readonly ParkAndCycleLot[]>): Promise<Response> {
  const wait = waitSeconds(request);
  if (wait > 0) return fail(429, { code: 'RATE_LIMITED', message: `Retry in ${wait} s.` }, { 'retry-after': String(wait) });
  try {
    return reply({ ok: true, lots: await readLots() }, 200, { 'cache-control': 'public, max-age=300' });
  } catch (error) {
    console.error('NCC Park and Cycle lots failed', error);
    return fail(502, { code: 'UPSTREAM_UNAVAILABLE', message: 'The NCC parking data could not be read.' });
  }
}
