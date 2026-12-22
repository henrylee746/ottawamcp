import assert from 'node:assert/strict';
import { test } from 'node:test';
import { releaseEditsIn } from './check-release-files.mjs';

const diffOf = (file, ...lines) => [`diff --git a/${file} b/${file}`, ...lines].join('\n');

test('flags a hand-edited changelog and a changed package version', () => {
  const diff = [
    diffOf('packages/server/CHANGELOG.md', '+a line'),
    diffOf('packages/server/package.json', '-  "version": "0.9.0",', '+  "version": "1.0.0",'),
    diffOf('packages/server/server.json', '-      "version": "0.9.0"'),
  ].join('\n');
  assert.deepEqual(releaseEditsIn(diff), [
    'packages/server/CHANGELOG.md',
    'packages/server/package.json (version)',
    'packages/server/server.json (version)',
  ]);
});

test('allows a new package, a dependency bump and the changelog notes', () => {
  const diff = [
    diffOf('packages/new/package.json', '+  "version": "0.0.0",'),
    diffOf('packages/web/package.json', '-    "next": "16.0.0",', '+    "next": "16.0.1",'),
    diffOf('packages/web/src/changelog-notes.ts', "+  '#1': {"),
  ].join('\n');
  assert.deepEqual(releaseEditsIn(diff), []);
});
