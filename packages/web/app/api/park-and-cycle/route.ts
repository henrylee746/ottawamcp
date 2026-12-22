import { fetchJson } from '@ottawamcp/server';
import { handleParkAndCycle } from '../../../src/tools/park-and-cycle.ts';

export const dynamic = 'force-dynamic';

async function fetchText(url: string) {
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`);
  return response.text();
}

export function GET(request: Request) {
  return handleParkAndCycle(request, fetchJson, fetchText);
}
