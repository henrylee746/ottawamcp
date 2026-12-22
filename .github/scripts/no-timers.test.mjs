import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const MOCKED_APIS = /\bapis:\s*\[[^\]]*\]/g;
const REAL_TIMER =
  /\b(setTimeout|setInterval|waitForTimeout)\b|['"](node:)?timers(\/promises)?['"]|\b(AbortSignal\.timeout|Atomics\.wait)\b/;
const usesRealTimer = (line) => REAL_TIMER.test(line.replace(MOCKED_APIS, ''));

test('tests use no real timers', () => {
  const files = globSync(['packages/*/test/**/*.{ts,tsx,mts,cts,js,mjs,cjs}', '.github/scripts/*.test.mjs'], { cwd: ROOT })
    .filter((file) => resolve(ROOT, file) !== fileURLToPath(import.meta.url));
  assert.ok(files.length > 0, 'found no test files to check');

  const found = files.flatMap((file) =>
    readFileSync(join(ROOT, file), 'utf8')
      .split('\n')
      .flatMap((line, index) => (usesRealTimer(line) ? [`${file}:${index + 1}: ${line.trim()}`] : [])),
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
    "await new Promise((resolve) => globalThis['setTimeout'](resolve, 5));",
    'Atomics.wait(cell, 0, 0, 50);',
  ]) {
    assert.ok(usesRealTimer(line), line);
  }
  for (const line of [
    "t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });",
    't.mock.timers.tick(60_000);',
    'await new Promise(setImmediate);',
  ]) {
    assert.ok(!usesRealTimer(line), line);
  }
});
