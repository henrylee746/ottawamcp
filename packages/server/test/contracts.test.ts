import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { CONTRACTS_PATH, listToolContracts } from '../src/build-contracts.ts';
import { renderContracts } from '../src/contracts.ts';

test('contracts.md matches the tools the server lists', async () => {
  const expected = renderContracts(await listToolContracts());
  assert.equal(readFileSync(CONTRACTS_PATH, 'utf8'), expected, 'contracts.md is out of date. Run `bun run build:contracts` and commit it.');
});

test('every tool has a section with arguments and a result, and every error code is explained', async () => {
  const tools = await listToolContracts();
  const text = renderContracts(tools);
  for (const tool of tools) assert.match(text, new RegExp(`^## ${tool.name}$`, 'm'));
  assert.equal((text.match(/^### Arguments$/gm) ?? []).length, tools.length);
  assert.equal((text.match(/^### Result$/gm) ?? []).length, tools.length);
  assert.match(text, /\| `NO_PLACE_INDEX` \| Address search needs the street file/);
});

test('table cells keep a pipe or a line break from splitting a row', () => {
  const text = renderContracts([
    {
      name: 'demo',
      inputSchema: { type: 'object', properties: { mode: { type: 'string', enum: ['a', 'b'], description: 'Line one\nline two | pipe' } }, required: ['mode'] },
    },
  ]);
  assert.match(text, /\| `mode` \| `"a"` \\\| `"b"` \| yes \| Line one line two \\\| pipe \|/);
});
