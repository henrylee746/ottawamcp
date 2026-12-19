import { handleDailyReliability } from '../../../../src/tools/daily-export.ts';
import { sharedDailyReliabilityCsv } from '../../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return handleDailyReliability(request, sharedDailyReliabilityCsv);
}
