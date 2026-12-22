import { handleDailyReliability } from '../../../../src/tools/daily-export.ts';
import { shared } from '../../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export function GET(request: Request) {
  return handleDailyReliability(request, (date) => shared().dailyReliabilityCsv(date));
}
