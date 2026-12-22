import { handleReliability } from '../../../src/tools/reliability.ts';
import { shared } from '../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const call = await shared().tools;
  return handleReliability(request, (input) => call({ tool: 'reliability', arguments: input }));
}
