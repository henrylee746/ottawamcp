import assert from 'node:assert/strict';
import { test } from 'node:test';
import { summarise, type Result } from '../src/baseline.ts';
import { compare, formatReport, signTest } from '../src/report.ts';
import type { RunFile } from '../src/results.ts';

const result = (id: string, correct: boolean, tools: string[] = []): Result => ({
  id,
  category: id < 'q3' ? 'a' : 'b',
  language: 'en',
  expected: { kind: 'exact', value: 'x' },
  reply: '',
  answer: correct ? 'x' : 'y',
  correct,
  ms: 1000,
  toolCalls: tools.map((name) => ({ name: `mcp__srv__${name}`, input: {} })),
  inputTokens: 10,
  outputTokens: 5,
});

const run = (tools: string, results: Result[], allowedTools?: string[]): RunFile => ({
  model: 'm',
  tools,
  runner: 'claude -p',
  ranAt: '',
  feed: {},
  ...(allowedTools === undefined ? {} : { allowedTools }),
  summary: summarise(results),
  results,
});

test('the sign test is the chance of a split this uneven if the tools changed nothing', () => {
  assert.equal(signTest(0, 0), null);
  assert.equal(signTest(5, 5), 1);
  assert.ok(Math.abs(signTest(8, 0)! - 2 / 256) < 1e-12);
  assert.ok(Math.abs(signTest(0, 8)! - 2 / 256) < 1e-12);
});

test('the arms are paired by question, and a repeated run counts as a share of a question', () => {
  const baseline = [run('none', [result('q1', false), result('q2', true), result('q3', false), result('q4', false)]), run('none', [result('q1', false), result('q2', false), result('q3', false), result('q4', false)])];
  const withTools = [
    run('srv', [result('q1', true, ['get']), result('q2', true, ['get']), result('q3', false), result('q4', false, ['get'])], ['get', 'list', 'drop']),
    run('srv', [result('q1', true, ['list']), result('q2', true, ['get']), result('q3', false), result('q4', false, ['get'])], ['get', 'list', 'drop']),
  ];
  const c = compare(baseline, withTools);
  assert.deepEqual([c.helped, c.hurt, c.unchanged], [['q1', 'q2'], [], 2]);
  assert.equal(c.baseline.accuracy, 0.125);
  assert.equal(c.tools.accuracy, 0.5);
  assert.deepEqual(c.noToolCall, ['q3']);
  assert.deepEqual(c.untouchedTools, ['drop']);
  assert.deepEqual(c.byCategory, { a: { total: 2, baseline: 0.5, tools: 2 }, b: { total: 2, baseline: 0, tools: 0 } });
  const text = formatReport(c);
  assert.match(text, /helped on 2, hurt on 0, and made no difference on 2/);
  assert.match(text, /never called a tool on 1 question\(s\): q3/);
  assert.match(text, /Tools no run called: drop/);
});

test('runs on different questions cannot be compared', () => {
  assert.throws(() => compare([run('none', [result('q1', true)])], [run('srv', [result('q2', true)])]), /not all made on the same questions/);
  assert.throws(() => compare([], [run('srv', [result('q1', true)])]), /at least one baseline run/);
});

test('runs from before the allowed tools were recorded report no untouched tools', () => {
  const c = compare([run('none', [result('q1', false)])], [run('srv', [result('q1', true, ['get'])])]);
  assert.equal(c.untouchedTools, null);
  assert.doesNotMatch(formatReport(c), /Tools no run called/);
});
