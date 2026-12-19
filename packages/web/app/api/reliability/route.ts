import { handleReliability } from '../../../src/tools/reliability.ts';
import { sharedTools } from '../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const call = await sharedTools();
  return handleReliability(request, (input) => call({ tool: 'reliability', arguments: input }));
}
