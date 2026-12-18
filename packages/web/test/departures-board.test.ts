import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isBoardTool, toBoardResult } from '../src/departures-board.ts';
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
