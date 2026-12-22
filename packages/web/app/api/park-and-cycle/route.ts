import { fetchJson } from '@ottawamcp/server';
import { handleParkAndCycle } from '../../../src/tools/park-and-cycle.ts';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return handleParkAndCycle(request, fetchJson);
}
