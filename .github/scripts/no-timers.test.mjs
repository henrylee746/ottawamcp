import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const MOCKED_APIS = /\bapis:\s*\[[^\]]*\]/g;
const REAL_TIMER =
  /\b(setTimeout|setInterval|waitForTimeout)\b|['"`](node:)?timers(\/promises)?['"`]|\b(AbortSignal\.timeout|Atomics\.wait(Async)?)\b/;
const QUOTES_TIMERS = ['no-timers.test.mjs', 'fetch-timeouts.test.mjs'];
const keepLineNumbers = (match) => match.replace(/[^\n]/g, '');

function realTimerLines(source) {
  return source
    .replace(MOCKED_APIS, keepLineNumbers)
    .split('\n')
    .flatMap((line, index) => (REAL_TIMER.test(line) ? [`${index + 1}: ${line.trim()}`] : []));
}

test('tests use no real timers', () => {
  const files = globSync(['packages/*/test/**/*.{ts,tsx,mts,cts,js,mjs,cjs}', '.github/scripts/*.test.mjs'], { cwd: ROOT })
    .filter((file) => !QUOTES_TIMERS.includes(basename(file)));
  assert.ok(files.length > 0, 'found no test files to check');

  const found = files.flatMap((file) =>
    realTimerLines(readFileSync(join(ROOT, file), 'utf8')).map((line) => `${file}:${line}`),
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
    'await Atomics.waitAsync(cell, 0, 0, 50).value;',
    'const { scheduler } = await import(`node:timers/promises`);',
  ]) {
    assert.equal(realTimerLines(line).length, 1, line);
  }
  for (const line of [
    "t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });",
    't.mock.timers.tick(60_000);',
    'await new Promise(setImmediate);',
    "t.mock.timers.enable({\n  apis: [\n    'setTimeout',\n    'setInterval',\n  ],\n});",
  ]) {
    assert.deepEqual(realTimerLines(line), [], line);
  }
  assert.deepEqual(realTimerLines("apis: [\n  'setTimeout',\n];\nsetTimeout(run, 5);"), ['4: setTimeout(run, 5);']);
});
