import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { defaultDataDir } from '../src/data-dir.ts';

// Paths are built with `join`, so the same test holds where the separator is a backslash.
test('a checkout keeps its data in packages/server/data, whether it runs from src or dist', () => {
  const data = join('/work', 'ottawamcp', 'packages', 'server', 'data');
  assert.equal(defaultDataDir(join('/work', 'ottawamcp', 'packages', 'server', 'src'), join('/home', 'me'), undefined), data);
  assert.equal(defaultDataDir(join('/work', 'ottawamcp', 'packages', 'server', 'dist'), join('/home', 'me'), join('/xdg')), data);
});

test('a package run from node_modules keeps its data in the user data folder, not in the cache', () => {
  const installed = join('/home', 'me', '.npm', '_npx', 'ab12', 'node_modules', '@ottawamcp', 'server', 'dist');
  assert.equal(defaultDataDir(installed, join('/home', 'me'), undefined), join('/home', 'me', '.local', 'share', 'ottawamcp'));
  assert.equal(defaultDataDir(installed, join('/home', 'me'), join('/xdg', 'data')), join('/xdg', 'data', 'ottawamcp'));
});
