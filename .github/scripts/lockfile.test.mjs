import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const FIELDS = ['name', 'version', 'dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

const readJson = (file) => JSON.parse(readFileSync(join(ROOT, file), 'utf8'));
const pick = (manifest) => Object.fromEntries(FIELDS.filter((field) => manifest[field]).map((field) => [field, manifest[field]]));

// `bun install --frozen-lockfile` passes when only a workspace's version is out of date, so compare them here.
test('bun.lock matches every package.json', () => {
  // bun.lock is JSON with trailing commas.
  const lock = JSON.parse(readFileSync(join(ROOT, 'bun.lock'), 'utf8').replace(/,(?=\s*[}\]])/g, ''));
  const dirs = ['', ...globSync(readJson('package.json').workspaces.map((path) => `${path}/package.json`), { cwd: ROOT }).map((file) => dirname(file).replaceAll('\\', '/'))];
  const expected = Object.fromEntries(dirs.map((dir) => [dir, pick(readJson(join(dir, 'package.json')))]));
  const actual = Object.fromEntries(Object.entries(lock.workspaces).map(([dir, manifest]) => [dir, pick(manifest)]));

  assert.deepEqual(actual, expected, 'bun.lock is out of date: run `bun install --lockfile-only` and commit it.');
});
