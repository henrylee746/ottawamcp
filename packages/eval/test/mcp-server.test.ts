import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import packageJson from '../package.json' with { type: 'json' };
import { inspectServer, safeName, usableTools, VERSION, type ServerConfig, type ToolInfo } from '../src/mcp-server.ts';

export const fixture: ServerConfig = { command: process.execPath, args: [join(import.meta.dirname, 'fixture-server.ts')], env: {} };

const tool = (name: string, readOnly: boolean): ToolInfo => ({ name, description: '', readOnly });

test('a real server is inspected for its tools, which of them are read-only, and its name', async () => {
  const inspection = await inspectServer(fixture);
  assert.equal(inspection.serverName, 'pet-registry');
  assert.deepEqual(
    inspection.tools.map(({ name, readOnly }) => [name, readOnly]),
    [['get_pet', true], ['list_pets', true], ['remove_pet', false]],
  );
});

test('only tools marked read-only may be called, unless the author names the ones to allow', () => {
  const tools = [tool('get', true), tool('delete', false)];
  assert.deepEqual(usableTools(tools).map((item) => item.name), ['get']);
  assert.deepEqual(usableTools(tools, ['delete']).map((item) => item.name), ['delete']);
  assert.throws(() => usableTools(tools, ['gett']), /does not have: gett/);
});

test('a server name becomes a label Claude can use in a tool name', () => {
  assert.equal(safeName('My Server (beta)'), 'My-Server-beta');
  assert.equal(safeName('???'), 'server');
});

test('the version given to servers is the version of the package', () => {
  assert.equal(VERSION, packageJson.version);
});
