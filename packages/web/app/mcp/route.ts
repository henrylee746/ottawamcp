import { waitSeconds } from '../../src/tools/rate-limit.ts';
import { sharedMcp } from '../../src/tools/shared.ts';

function serve(request: Request): Response | Promise<Response> {
  const wait = waitSeconds(request);
  if (wait > 0) return new Response('Too many requests.', { status: 429, headers: { 'cache-control': 'no-store', 'retry-after': String(wait) } });
  return sharedMcp().fetch(request);
}

export { serve as DELETE, serve as GET, serve as POST };
