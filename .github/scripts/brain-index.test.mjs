import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

test('brain/index.md lists every note', () => {
  const copy = mkdtempSync(join(tmpdir(), 'brain-'));
  cpSync('brain', join(copy, 'brain'), { recursive: true });
  execFileSync(resolve('.claude/hooks/auto-index-brain.sh'), { env: { ...process.env, CLAUDE_PROJECT_DIR: copy }, input: '' });
  assert.equal(
    readFileSync('brain/index.md', 'utf8'),
    readFileSync(join(copy, 'brain/index.md'), 'utf8'),
    'Run: CLAUDE_PROJECT_DIR=. .claude/hooks/auto-index-brain.sh < /dev/null',
  );
});
