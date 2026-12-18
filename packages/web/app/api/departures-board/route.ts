import { nextDeparturesAppHtml } from '@ottawamcp/server';

export function GET() {
  return new Response(nextDeparturesAppHtml, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}
