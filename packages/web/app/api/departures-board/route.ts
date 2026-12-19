import { nextDeparturesAppHtml } from '@ottawamcp/server';

/** The board speaks French itself, from the `language` of the tool call the page hands it. */
export function GET() {
  return new Response(nextDeparturesAppHtml, {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}
