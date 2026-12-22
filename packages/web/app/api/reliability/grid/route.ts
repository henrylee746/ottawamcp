import { handleReliabilityGrid } from '../../../../src/tools/reliability-grid.ts';
import { shared } from '../../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  const { uncachedReliabilityGrid, gridCache } = shared();
  return handleReliabilityGrid(request, uncachedReliabilityGrid, { cache: gridCache });
}
