import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nextDeparturesAppHtml } from '@ottawamcp/server';
import { GET } from '../app/api/departures-board/route.ts';
import { COPY } from '../src/copy.ts';
import { boardInput, isBoardTool, SUGGESTED_STOPS, toBoardResult } from '../src/departures-board.ts';
import type { ToolReply } from '../src/tools/caller.ts';

test('the board page forwards only the tools the board calls', () => {
  assert.equal(isBoardTool('next_departures'), true);
  assert.equal(isBoardTool('find_stop'), true);
  assert.equal(isBoardTool('live_buses'), true);
  assert.equal(isBoardTool('commute_advice'), false);
});

test('a tool answer becomes the structured result the board draws', () => {
  const reply = { ok: true, answer: { stop_code: '3011' }, ms: 12 } as ToolReply;
  assert.deepEqual(toBoardResult(reply), { structuredContent: { stop_code: '3011' } });
});

test('a tool error becomes the text the board shows', () => {
  const reply: ToolReply = { ok: false, error: { code: 'UNKNOWN_STOP', message: 'No OC Transpo stop has code 9999.' }, ms: 4 };
  assert.deepEqual(toBoardResult(reply), { isError: true, content: [{ type: 'text', text: 'No OC Transpo stop has code 9999.' }] });
});

test('the board is told the page language, so /fr shows it in French', () => {
  assert.deepEqual(boardInput('3011', 'fr'), { stop_code: '3011', limit: 5, language: 'fr' });
  assert.equal(boardInput('3011', 'en').language, 'en');
});

test('the page serves the server board as written, and it carries French for the call to pick', async () => {
  const response = GET();
  assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
  const html = await response.text();
  assert.equal(html, nextDeparturesAppHtml);
  assert.ok(html.includes('"fr":{') && html.includes('Où sont les bus'));
});

test('a failed tool on a French board shows the French message, and English keeps the server text', () => {
  const reply: ToolReply = { ok: false, error: { code: 'UNKNOWN_STOP', message: 'No OC Transpo stop has code 9999.' }, ms: 4 };
  assert.deepEqual(toBoardResult(reply, COPY.fr.errors), { isError: true, content: [{ type: 'text', text: COPY.fr.errors.UNKNOWN_STOP }] });
});

test('French page copy gives the same keys as English for the board and its map', () => {
  assert.deepEqual(Object.keys(COPY.fr).sort(), Object.keys(COPY.en).sort());
  assert.deepEqual(Object.keys(COPY.fr.mapControls).sort(), Object.keys(COPY.en.mapControls).sort());
  assert.ok(COPY.fr.boardToolUnavailable.length > 0);
  for (const key of ['outsideServiceArea', 'useWithAiSummary', 'departuresLead', 'stopCodePlaceholder', 'suggestedStopsHeading'] as const) {
    assert.ok(COPY.en[key].length > 0, `en.${key}`);
    assert.ok(COPY.fr[key].length > 0, `fr.${key}`);
  }
});

test('suggested stops have unique 4-digit codes and bilingual names', () => {
  assert.ok(SUGGESTED_STOPS.length >= 4);
  const codes = new Set(SUGGESTED_STOPS.map((stop) => stop.code));
  assert.equal(codes.size, SUGGESTED_STOPS.length);
  for (const stop of SUGGESTED_STOPS) {
    assert.match(stop.code, /^\d{4}$/);
    assert.ok(stop.name.en.length > 0);
    assert.ok(stop.name.fr.length > 0);
  }
});
