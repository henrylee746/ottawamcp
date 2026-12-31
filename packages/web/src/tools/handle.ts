import { issueText } from './cached-json.ts';
import { ToolRequest, type ToolCaller } from './caller.ts';
import { readBody } from './read-body.ts';

/** Far above the longest real call: `live_buses` with its 500 trip ids. */
export const MAX_TOOL_REQUEST_BYTES = 64 * 1024;

/** Answers `{ tool, arguments }` with a `ToolReply`. A tool error is a normal reply: the request itself worked. */
export async function handleToolRequest(request: Request, callTool: ToolCaller): Promise<Response> {
  const text = await readBody(request, MAX_TOOL_REQUEST_BYTES).catch(() => '');
  if (text === null) return Response.json({ ok: false, error: { code: 'INVALID_INPUT', message: 'The request body is too large.' }, ms: 0 }, { status: 413 });
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {}
  const parsed = ToolRequest.safeParse(body);
  if (!parsed.success) return Response.json({ ok: false, error: { code: 'INVALID_INPUT', message: issueText(parsed.error) }, ms: 0 }, { status: 400 });
  return Response.json(await callTool(parsed.data));
}
