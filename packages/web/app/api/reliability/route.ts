import { reliabilityInput } from '@ottawamcp/server';
import { waitSeconds } from '../../../src/tools/rate-limit.ts';
import { sharedTools } from '../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const wait = waitSeconds(request);
  if (wait > 0) return Response.json({ error: `Retry in ${wait} s.` }, { status: 429, headers: { 'retry-after': String(wait) } });
  const url = new URL(request.url);
  const hour = url.searchParams.get('hour');
  const parsed = reliabilityInput.safeParse({
    route: url.searchParams.get('route') ?? '',
    ...(url.searchParams.get('stop_code') ? { stop_code: url.searchParams.get('stop_code') } : {}),
    ...(hour !== null && hour !== '' ? { hour: Number(hour) } : {}),
    ...(url.searchParams.get('time') ? { time: url.searchParams.get('time') } : {}),
    ...(url.searchParams.get('day_type') ? { day_type: url.searchParams.get('day_type') } : {}),
  });
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    return Response.json({ error: message }, { status: 400 });
  }
  const reply = await (await sharedTools())({ tool: 'reliability', arguments: parsed.data });
  if (!reply.ok) return Response.json({ error: reply.error }, { status: 400 });
  return Response.json(reply.answer, { headers: { 'cache-control': 'no-store' } });
}
