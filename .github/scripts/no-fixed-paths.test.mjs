import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const FIXED_PATH = /['"`]\/(nonexistent|does-?not-?exist|no-such[\w-]*|tmp)[\w.\\/-]*['"`]/;

function fixedPathLines(source) {
  return source.split('\n').flatMap((line, index) => (FIXED_PATH.test(line) ? [`${index + 1}: ${line.trim()}`] : []));
}

test('tests use no fixed filesystem paths', () => {
  const files = globSync(['packages/*/test/**/*.{ts,tsx,mts,cts,js,mjs,cjs}', '.github/scripts/*.test.mjs'], { cwd: ROOT })
    .filter((file) => resolve(ROOT, file) !== fileURLToPath(import.meta.url));
  assert.ok(files.length > 0, 'found no test files to check');

  const found = files.flatMap((file) =>
    fixedPathLines(readFileSync(join(ROOT, file), 'utf8')).map((line) => `${file}:${line}`),
  );

  assert.deepEqual(found, [], "Build the path inside mkdtempSync(join(tmpdir(), '...')), so nothing on the machine can already be there.");
});

test('the pattern catches fixed paths and allows routes and temp paths', () => {
  for (const line of [
    "dbPath: '/nonexistent/gtfs.sqlite',",
    'const out = "/tmp/out.json";',
    "open('/does-not-exist');",
  ]) {
    assert.equal(fixedPathLines(line).length, 1, line);
  }
  for (const line of [
    "await fetch('/api/health');",
    "const path = join(mkdtempSync(join(tmpdir(), 'x-')), 'gtfs.sqlite');",
    "new URL('https://example.com/tmp');",
  ]) {
    assert.deepEqual(fixedPathLines(line), [], line);
  }
});
