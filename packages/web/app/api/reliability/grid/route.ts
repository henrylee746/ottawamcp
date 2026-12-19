import { handleReliabilityGrid } from '../../../../src/tools/reliability-grid.ts';
import { sharedReliabilityGrid, sharedReliabilityGridCache } from '../../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return handleReliabilityGrid(request, sharedReliabilityGrid, { cache: sharedReliabilityGridCache() });
}
