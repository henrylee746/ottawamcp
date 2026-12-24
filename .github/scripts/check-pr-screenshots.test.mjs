import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkPrScreenshots, countScreenshots, uiFilesFrom } from './check-pr-screenshots.mjs';

test('selects only UI files under packages/web', () => {
  const files = [
    'packages/server/src/tools/commute-advice.ts',
    'packages/web/app/api/health/route.ts',
    'packages/web/app/mcp/route.ts',
    'packages/web/src/changelog-notes.ts',
    'packages/web/test/trip-url.test.ts',
    'packages/web/src/components/walk-field.tsx',
    'packages/web/app/[lang]/styles.css',
    'packages/web/src/copy.ts',
    'packages/web/src/reliability-copy.ts',
    'packages/web/app/icon.svg',
  ];
  assert.deepEqual(uiFilesFrom(files), [
    'packages/web/src/components/walk-field.tsx',
    'packages/web/app/[lang]/styles.css',
    'packages/web/src/copy.ts',
    'packages/web/src/reliability-copy.ts',
    'packages/web/app/icon.svg',
  ]);
});

test('passes when no UI files changed', () => {
  const result = checkPrScreenshots({ files: ['packages/server/src/planner/plan.ts', 'README.md'], body: '' });
  assert.equal(result.ok, true);
});

test('fails when UI files changed with only one screenshot', () => {
  assert.equal(checkPrScreenshots({ files: ['packages/web/src/copy.ts'], body: '![After](https://example.com/after.png)' }).ok, false);
});

test('fails when UI files changed without an embedded screenshot', () => {
  const result = checkPrScreenshots({
    files: ['packages/web/src/components/walk-field.tsx'],
    body: '## Screenshots\n<!-- ![desktop](https://example.com/placeholder.png) -->\n![]()\n',
  });
  assert.equal(result.ok, false);
  assert.match(result.reason, /walk-field\.tsx/);
});

test('counts markdown images and HTML img tags', () => {
  assert.equal(countScreenshots('![Desktop EN](https://github.com/user-attachments/assets/abc-123)'), 1);
  assert.equal(countScreenshots('<img width="390" alt="Mobile FR" src="https://github.com/user-attachments/assets/def-456" />'), 1);
  assert.equal(countScreenshots('<img src=\'https://example.com/a.png\'>'), 1);
  assert.equal(checkPrScreenshots({ files: ['packages/web/src/copy.ts'], body: '![Desktop](https://example.com/a.png) <img src="https://example.com/b.png">' }).ok, true);
});

test('ignores images inside HTML comments', () => {
  assert.equal(countScreenshots('<!-- <img src="https://example.com/template.png"> -->'), 0);
  assert.equal(countScreenshots('<!-- ![alt](https://example.com/template.png) -->'), 0);
});
