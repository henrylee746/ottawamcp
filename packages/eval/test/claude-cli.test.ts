import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStream } from '../src/claude-cli.ts';

const usage = { input_tokens: 2, cache_creation_input_tokens: 100, cache_read_input_tokens: 50, output_tokens: 30 };
const line = (value: unknown) => JSON.stringify(value);

test('the stream gives the final reply and every tool call in order', () => {
  const stdout = [
    line({ type: 'system', subtype: 'init' }),
    line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'a', name: 'mcp__ottawa__find_stop', input: { query: 'Hurdman' } }] } }),
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'stop 3023 HURDMAN' }] } }),
    line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'b', name: 'mcp__ottawa__next_departures', input: { stop_code: '3023' } }, { type: 'text', text: 'Looking.' }] } }),
    line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'b', content: [{ type: 'text', text: '07:05' }, { type: 'text', text: '07:20' }] }] } }),
    line({ type: 'result', subtype: 'success', is_error: false, result: 'It is 3023.\nANSWER: 3023', usage }),
  ].join('\n');
  assert.deepEqual(parseStream(stdout), {
    text: 'It is 3023.\nANSWER: 3023',
    toolCalls: [
      { name: 'mcp__ottawa__find_stop', input: { query: 'Hurdman' } },
      { name: 'mcp__ottawa__next_departures', input: { stop_code: '3023' } },
    ],
    toolResults: [
      { tool: 'mcp__ottawa__find_stop', text: 'stop 3023 HURDMAN' },
      { tool: 'mcp__ottawa__next_departures', text: '07:05\n07:20' },
    ],
    inputTokens: 152,
    outputTokens: 30,
  });
});

test('a run with no tool calls has an empty list', () => {
  const stdout = line({ type: 'result', is_error: false, result: 'ANSWER: 1', usage });
  assert.deepEqual(parseStream(stdout).toolCalls, []);
});

test('an error result or a stream with no result is an error, not an empty answer', () => {
  assert.throws(() => parseStream(line({ type: 'result', is_error: true, result: 'Credit balance is too low', usage })), /Credit balance/);
  assert.throws(() => parseStream(line({ type: 'system' })), /without a result/);
});

test('a server that failed to start is an error, because the model would run with no tools and score as if tools do not help', () => {
  const stdout = [
    line({ type: 'system', subtype: 'init', mcp_servers: [{ name: 'pets', status: 'failed' }] }),
    line({ type: 'result', is_error: false, result: 'ANSWER: 1', usage }),
  ].join('\n');
  assert.throws(() => parseStream(stdout), /pets \(failed\) did not start/);
  const fine = [line({ type: 'system', mcp_servers: [{ name: 'pets', status: 'connected' }] }), line({ type: 'result', is_error: false, result: 'ANSWER: 1', usage })].join('\n');
  assert.equal(parseStream(fine).text, 'ANSWER: 1');
});
