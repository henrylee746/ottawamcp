import { nextDeparturesAppHtml } from '@ottawamcp/server';
import { localizeBoard } from '../../../src/board-copy.ts';
import { isLanguage } from '../../../src/language.ts';

export function GET(request: Request) {
  const lang = new URL(request.url).searchParams.get('lang') ?? 'en';
  return new Response(localizeBoard(nextDeparturesAppHtml, isLanguage(lang) ? lang : 'en'), {
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}
