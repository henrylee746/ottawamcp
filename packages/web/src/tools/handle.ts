import { issueText } from './cached-json.ts';
import { ToolRequest, type ToolCaller } from './caller.ts';

/** Answers `{ tool, arguments }` with a `ToolReply`. A tool error is a normal reply: the request itself worked. */
export async function handleToolRequest(request: Request, callTool: ToolCaller): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const parsed = ToolRequest.safeParse(body);
  if (!parsed.success) return Response.json({ ok: false, error: { code: 'INVALID_INPUT', message: issueText(parsed.error) }, ms: 0 }, { status: 400 });
  return Response.json(await callTool(parsed.data));
}
