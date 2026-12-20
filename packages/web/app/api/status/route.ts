import { waitSeconds } from '../../../src/tools/rate-limit.ts';
import { sharedStatus } from '../../../src/tools/shared.ts';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const wait = waitSeconds(request);
  if (wait > 0) return Response.json({ error: `Retry in ${wait} s.` }, { status: 429, headers: { 'cache-control': 'no-store', 'retry-after': String(wait) } });
  try {
    return Response.json(await sharedStatus(), { headers: { 'cache-control': 'no-store' } });
  } catch (error) {
    console.error('feed status failed', error);
    return Response.json({ error: 'The status could not be read.' }, { status: 500 });
  }
}
