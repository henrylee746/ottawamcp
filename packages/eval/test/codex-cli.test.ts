import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCodexArgs, parseCodexStream } from '../src/codex-cli.ts';

const usage = { input_tokens: 150, cached_input_tokens: 100, output_tokens: 30 };
const line = (value: unknown) => JSON.stringify(value);
const message = (text: string) => line({ type: 'item.completed', item: { id: 'm', type: 'agent_message', text } });
const done = line({ type: 'turn.completed', usage });

test('the stream gives the final reply and every MCP tool call in order', () => {
  const stdout = [
    line({ type: 'thread.started', thread_id: 't' }),
    line({ type: 'turn.started' }),
    line({ type: 'item.completed', item: { id: 'a', type: 'mcp_tool_call', server: 'ottawa', tool: 'find_stop', arguments: { query: 'Hurdman' }, result: { content: [{ type: 'text', text: 'stop 3023 HURDMAN' }] }, error: null, status: 'completed' } }),
    message('Looking.'),
    line({ type: 'item.completed', item: { id: 'b', type: 'mcp_tool_call', server: 'ottawa', tool: 'next_departures', arguments: { stop_code: '3023' }, result: { content: [{ type: 'text', text: '07:05' }, { type: 'text', text: '07:20' }] }, error: null, status: 'completed' } }),
    line({ type: 'item.completed', item: { id: 'c', type: 'mcp_tool_call', server: 'ottawa', tool: 'find_route', arguments: null, result: null, error: { message: 'route not found' }, status: 'failed' } }),
    message('It is 3023.\nANSWER: 3023'),
    done,
  ].join('\n');
  assert.deepEqual(parseCodexStream(stdout), {
    text: 'It is 3023.\nANSWER: 3023',
    toolCalls: [
      { name: 'mcp__ottawa__find_stop', input: { query: 'Hurdman' } },
      { name: 'mcp__ottawa__next_departures', input: { stop_code: '3023' } },
      { name: 'mcp__ottawa__find_route', input: {} },
    ],
    toolResults: [
      { tool: 'mcp__ottawa__find_stop', text: 'stop 3023 HURDMAN' },
      { tool: 'mcp__ottawa__next_departures', text: '07:05\n07:20' },
      { tool: 'mcp__ottawa__find_route', text: 'route not found' },
    ],
    inputTokens: 150,
    outputTokens: 30,
  });
});

test('a run with no tool calls has an empty list', () => {
  const reply = parseCodexStream([message('ANSWER: 1'), done].join('\n'));
  assert.deepEqual([reply.text, reply.toolCalls, reply.toolResults], ['ANSWER: 1', [], []]);
});

test("codex's own resource tools are not the server's tool calls, so a baseline stays at zero", () => {
  const stdout = [
    line({ type: 'item.completed', item: { id: 'a', type: 'mcp_tool_call', server: 'codex', tool: 'list_mcp_resources', arguments: {}, result: { content: [{ type: 'text', text: '{"resources":[]}' }] }, error: null, status: 'completed' } }),
    message('ANSWER: 1'),
    done,
  ].join('\n');
  assert.deepEqual(parseCodexStream(stdout).toolCalls, []);
});

test('an error, a failed turn, or a stream with no completed turn is an error, not an empty answer', () => {
  assert.throws(() => parseCodexStream(line({ type: 'error', message: 'model not supported' })), /model not supported/);
  assert.throws(() => parseCodexStream([message('ANSWER: 1'), line({ type: 'turn.failed', error: { message: 'usage limit reached' } })].join('\n')), /usage limit reached/);
  assert.throws(() => parseCodexStream(message('ANSWER: 1')), /without a result/);
  assert.throws(() => parseCodexStream(done), /without a result/);
});

const base = [
  'exec', '--ephemeral', '--ignore-user-config', '--ignore-rules', '--skip-git-repo-check', '--model', 'gpt-5.6-luna', '--json',
  '-c', 'approval_policy="never"',
  '-c', 'sandbox_mode="read-only"',
  '-c', 'features.shell_tool=false',
  '-c', 'features.unified_exec=false',
  '-c', 'features.multi_agent=false',
  '-c', 'features.apps=false',
  '-c', 'features.plugins=false',
  '-c', 'features.hooks=false',
  '-c', 'web_search="disabled"',
  '-c', 'developer_instructions="Answer.\\nEnd with \\"ANSWER:\\"."',
];
const system = 'Answer.\nEnd with "ANSWER:".';
const tool = (name: string) => ({ name, description: '', readOnly: true });

test('the baseline has no MCP server and reads the question from stdin', () => {
  assert.deepEqual(buildCodexArgs({ model: 'gpt-5.6-luna', system }), [...base, '-']);
});

test('a command server gets its command, args and env, must start, and offers only the allowed tools', () => {
  const tools = { target: { name: 'pets', config: { command: 'node', args: ['C:\\srv\\bin.js', '--flag'], env: { API_KEY: 'a"b', 'X.Y': '1' } } }, allowed: [tool('get_pet'), tool('list_pets')], all: [tool('get_pet'), tool('list_pets'), tool('remove_pet')] };
  assert.deepEqual(buildCodexArgs({ model: 'gpt-5.6-luna', system, tools }), [
    ...base,
    '-c', 'mcp_servers.pets.command="node"',
    '-c', 'mcp_servers.pets.args=["C:\\\\srv\\\\bin.js","--flag"]',
    '-c', 'mcp_servers.pets.env={"API_KEY"="a\\"b", "X.Y"="1"}',
    '-c', 'mcp_servers.pets.required=true',
    '-c', 'mcp_servers.pets.enabled_tools=["get_pet","list_pets"]',
    '-',
  ]);
});

test('an http server gets its url', () => {
  const tools = { target: { name: 'remote', config: { type: 'http' as const, url: 'https://example.com/mcp' } }, allowed: [tool('search')], all: [tool('search')] };
  assert.deepEqual(buildCodexArgs({ model: 'gpt-5.6-luna', system, tools }), [
    ...base,
    '-c', 'mcp_servers.remote.url="https://example.com/mcp"',
    '-c', 'mcp_servers.remote.required=true',
    '-c', 'mcp_servers.remote.enabled_tools=["search"]',
    '-',
  ]);
});
