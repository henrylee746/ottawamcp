import { handleToolRequest } from '../../../src/tools/handle.ts';
import { sharedTools } from '../../../src/tools/shared.ts';

export async function POST(request: Request) {
  return handleToolRequest(request, await sharedTools());
}
