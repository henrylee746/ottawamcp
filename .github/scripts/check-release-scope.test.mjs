import assert from 'node:assert/strict';
import { test } from 'node:test';
import { unnamedReleases } from './check-release-scope.mjs';

const web = 'packages/web/src/copy.ts';
const server = 'packages/server/src/server.ts';
const evaluation = 'packages/eval/src/mcp-server.ts';

test('flags a title whose scope hides a package release', () => {
  for (const title of ['feat(web): a', 'fix(web): a', 'perf(web): a', 'revert(web): a', 'chore(web)!: a']) {
    assert.deepEqual(unnamedReleases(title, [web, server]), ['server'], title);
  }
  assert.deepEqual(unnamedReleases('feat(web): a', [server, evaluation]), ['server', 'eval']);
  assert.deepEqual(unnamedReleases('fix(server): a', [server, evaluation]), ['eval']);
});

test('allows a title that names the package, names no scope or releases nothing', () => {
  assert.deepEqual(unnamedReleases('fix(server): a', [web, server]), []);
  assert.deepEqual(unnamedReleases('feat: a', [web, server, evaluation]), []);
  assert.deepEqual(unnamedReleases('refactor(web): a', [web, server]), []);
  assert.deepEqual(unnamedReleases('fix(web): a', [web, 'packages/server-tools/a.ts']), []);
});
