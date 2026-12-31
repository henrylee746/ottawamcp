import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';

const wrapper = resolve('adapters/noodle/claude');

/** What the wrapper passes to `noodle` (null when it does not call it) and to the real `claude`. */
function start(env) {
  const bin = mkdtempSync(join(tmpdir(), 'noodle-'));
  const fake = (name, body) => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  const log = join(bin, 'log');
  fake('noodle', `printf '%s\\n' "$@" > '${log}'`);
  fake('claude', 'echo "${CLAUDE_CODE_EXIT_AFTER_STOP_DELAY:-stays}"; printf \'%s\\n\' "$@"');
  const out = execFileSync(wrapper, ['--model', 'a b'], { env: { PATH: `${bin}:${process.env['PATH']}`, ...env }, encoding: 'utf8' });
  const [delay, ...args] = out.trim().split('\n');
  return { delay, args, hold: existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : null };
}

test('a task agent starts with its work held, and exits once idle', () => {
  const { delay, args, hold } = start({ NOODLE_SESSION_ID: 'cook-1', NOODLE_WORKTREE: '/repo/.worktrees/7' });
  assert.ok(Number(delay) > 0);
  assert.deepEqual(args, ['--model', 'a b']);
  assert.deepEqual(hold.slice(0, 7), ['event', 'emit', 'stage_message', '--project-dir', '/repo', '--session', 'cook-1']);
  assert.equal(JSON.parse(hold[8]).blocking, true);
});

test('the scheduler stays open and holds nothing', () => {
  const { delay, args, hold } = start({ NOODLE_SESSION_ID: 'schedule-1', NOODLE_WORKTREE: '/repo' });
  assert.equal(delay, 'stays');
  assert.deepEqual(args, ['--model', 'a b']);
  assert.equal(hold, null);
});

test('Noodle starts Claude through the wrapper', () => {
  assert.match(readFileSync('.noodle.toml', 'utf8'), /^\[agents\.claude\]\npath = "adapters\/noodle"$/m);
});
