import { handleParkAndCycle } from '../../../src/tools/park-and-cycle.ts';
import { sharedParkAndCycle } from '../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return handleParkAndCycle(request, sharedParkAndCycle);
}
