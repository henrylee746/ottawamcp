import type { ToolReply } from '../../../src/tools/caller.ts';
import { handleToolRequest } from '../../../src/tools/handle.ts';
import { waitSeconds } from '../../../src/tools/rate-limit.ts';
import { sharedTools } from '../../../src/tools/shared.ts';

export async function POST(request: Request) {
  const wait = waitSeconds(request);
  if (wait > 0) {
    const reply: ToolReply = { ok: false, error: { code: 'RATE_LIMITED', message: `Retry in ${wait} s.` }, ms: 0 };
    return Response.json(reply, { status: 429, headers: { 'cache-control': 'no-store', 'retry-after': String(wait) } });
  }
  return handleToolRequest(request, await sharedTools());
}
