import { sharedScheduledTrains } from '../../../src/tools/shared.ts';
import { handleTrains } from '../../../src/tools/trains.ts';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return handleTrains(request, sharedScheduledTrains);
}
