import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultDataDir } from '../src/data-dir.ts';

test('a checkout keeps its data in packages/server/data, whether it runs from src or dist', () => {
  assert.equal(defaultDataDir('/work/ottawamcp/packages/server/src', '/home/me', undefined), '/work/ottawamcp/packages/server/data');
  assert.equal(defaultDataDir('/work/ottawamcp/packages/server/dist', '/home/me', '/xdg'), '/work/ottawamcp/packages/server/data');
});

test('a package run from node_modules keeps its data in the user data folder, not in the cache', () => {
  const installed = '/home/me/.npm/_npx/ab12/node_modules/@ottawamcp/server/dist';
  assert.equal(defaultDataDir(installed, '/home/me', undefined), '/home/me/.local/share/ottawamcp');
  assert.equal(defaultDataDir(installed, '/home/me', '/xdg/data'), '/xdg/data/ottawamcp');
});
