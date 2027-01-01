import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

function externalFetchesWithoutTimeout(source) {
  return [...source.matchAll(/\bfetch(Fn|Impl)?\((?!\s*['"`]\/)/g)].flatMap((match) => {
    let depth = 0;
    let end = match.index;
    do {
      end = source.slice(end).search(/[()]/) + end + 1;
      depth += source[end - 1] === '(' ? 1 : -1;
    } while (depth > 0);
    const call = source.slice(match.index, end);
    return call.includes('AbortSignal.timeout(') ? [] : [`${source.slice(0, match.index).split('\n').length}: ${call.split('\n')[0]}`];
  });
}

test('every request to another host has a timeout', () => {
  const files = globSync('packages/*/src/**/*.{ts,tsx}', { cwd: ROOT });
  assert.ok(files.length > 0, 'found no source files to check');
  const found = files.flatMap((file) => externalFetchesWithoutTimeout(readFileSync(join(ROOT, file), 'utf8')).map((line) => `${file}:${line}`));
  assert.deepEqual(found, [], 'Pass signal: AbortSignal.timeout(ms), so a stalled host cannot hang the answer.');
});

test('the check catches a missing timeout and allows a page calling its own API', () => {
  assert.deepEqual(externalFetchesWithoutTimeout('const a = 1;\nawait fetch(url);'), ['2: fetch(url)']);
  assert.deepEqual(externalFetchesWithoutTimeout("await fetchImpl(f(url), {\n  method: 'POST',\n});"), ['1: fetchImpl(f(url), {']);
  for (const call of [
    'fetch(f(url), {\n  signal: AbortSignal.timeout(5_000),\n})',
    "fetch('/api/status')",
    'fetch(`/api/reliability/grid?${params}`)',
  ]) {
    assert.deepEqual(externalFetchesWithoutTimeout(call), [], call);
  }
});
