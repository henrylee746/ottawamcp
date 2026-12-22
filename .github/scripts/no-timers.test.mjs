import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const REAL_TIMER =
  /(?<!['"])\b(setTimeout|setInterval)\b(?!['"])|['"](node:)?timers(\/promises)?['"]|\bAbortSignal\.timeout\b|\bwaitForTimeout\b/;

test('tests use no real timers', () => {
  const files = globSync(['packages/*/test/**/*.{ts,mjs,js}', '.github/scripts/*.test.mjs'], { cwd: ROOT })
    .filter((file) => basename(file) !== basename(import.meta.url));
  assert.ok(files.length > 0, 'found no test files to check');

  const found = files.flatMap((file) =>
    readFileSync(join(ROOT, file), 'utf8')
      .split('\n')
      .flatMap((line, index) => (REAL_TIMER.test(line) ? [`${file}:${index + 1}: ${line.trim()}`] : [])),
  );

  assert.deepEqual(found, [], 'Use t.mock.timers, or await the event that marks the work done.');
});

test('the pattern catches real timers and allows mocked ones', () => {
  for (const line of [
    'await new Promise((resolve) => setTimeout(resolve, 5));',
    'const timer = globalThis.setInterval(poll, 10);',
    "import { setTimeout as sleep } from 'node:timers/promises';",
    'await fetch(url, { signal: AbortSignal.timeout(50) });',
    'await page.waitForTimeout(500);',
  ]) {
    assert.match(line, REAL_TIMER);
  }
  for (const line of [
    "t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });",
    't.mock.timers.tick(60_000);',
    'await new Promise(setImmediate);',
  ]) {
    assert.doesNotMatch(line, REAL_TIMER);
  }
});
