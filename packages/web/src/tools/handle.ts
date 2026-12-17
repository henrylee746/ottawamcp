import { ToolRequest, type ToolCaller } from './caller.ts';

/** Answers `{ tool, arguments }` with a `ToolReply`. A tool error is a normal reply: the request itself worked. */
export async function handleToolRequest(request: Request, callTool: ToolCaller): Promise<Response> {
  const body: unknown = await request.json().catch(() => null);
  const parsed = ToolRequest.safeParse(body);
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    return Response.json({ ok: false, error: { code: 'INVALID_INPUT', message }, ms: 0 }, { status: 400 });
  }
  return Response.json(await callTool(parsed.data));
}
