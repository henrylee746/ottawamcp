import { parseToolErrorText, type ReliabilityGridResult, reliabilityGridInput } from '@ottawamcp/server';
import type * as z from 'zod/v4';
import type { ToolFailure } from './caller.ts';
import { waitSeconds } from './rate-limit.ts';

export type ReliabilityGrid = (input: z.output<typeof reliabilityGridInput>) => Promise<ReliabilityGridResult>;

/** The code and message of a ToolError thrown by a reliability helper, or INTERNAL for anything else. */
export function toolFailure(error: unknown): ToolFailure {
  const parsed = error instanceof Error && error.name === 'ToolError' && 'code' in error ? parseToolErrorText(`${String(error.code)}: ${error.message}`) : null;
  if (parsed) return parsed;
  console.error('ottawamcp reliability failed:', error);
  return { code: 'INTERNAL', message: 'The reliability history could not be read. See the server log.' };
}

const STATUS: Partial<Record<ToolFailure['code'], number>> = { NO_DATABASE: 503, OUTDATED_DATABASE: 503, INTERNAL: 500 };

const fail = (status: number, error: ToolFailure, headers: Record<string, string> = {}) =>
  Response.json({ error }, { status, headers: { 'cache-control': 'no-store', ...headers } });

/** Answers `?route=&stop_code=` with the reliability grid, or `{ error: { code, message } }`. */
export async function handleReliabilityGrid(request: Request, grid: ReliabilityGrid): Promise<Response> {
  const wait = waitSeconds(request);
  if (wait > 0) return fail(429, { code: 'RATE_LIMITED', message: `Retry in ${wait} s.` }, { 'retry-after': String(wait) });
  const url = new URL(request.url);
  const stopCode = url.searchParams.get('stop_code');
  const parsed = reliabilityGridInput.safeParse({ route: url.searchParams.get('route') ?? '', ...(stopCode ? { stop_code: stopCode } : {}) });
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    return fail(400, { code: 'INVALID_INPUT', message });
  }
  try {
    return Response.json(await grid(parsed.data), { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    const failure = toolFailure(error);
    return fail(STATUS[failure.code] ?? 400, failure);
  }
}
