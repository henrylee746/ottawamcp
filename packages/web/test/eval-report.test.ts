import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildEvalReport } from '../src/eval-report.ts';

const questions = {
  feed: { serviceDate: '2027-01-19', timetableLastModified: 'x', parkAndRideFetchedAt: 'y' },
  questions: [
    { id: 'q1', category: 'stop-code', language: 'en', question: 'Code of Hurdman?', expected: { kind: 'exact', value: '3023' } },
    { id: 'q2', category: 'stop-code', language: 'fr', question: 'Code de Lyon?', expected: { kind: 'exact', value: '3051' } },
    { id: 'q3', category: 'routes', language: 'en', question: 'Routes at 1030?', expected: { kind: 'set', items: ['53', '80'] } },
  ],
};

const run = (tools: 'none' | 'ottawa', correct: boolean[], ms = 1000, calls = 0) => ({
  model: 'm',
  tools,
  ranAt: tools === 'none' ? '2026-12-18T10:00:00Z' : '2026-12-18T11:00:00Z',
  results: questions.questions.map((question, index) => ({
    id: question.id,
    answer: correct[index] ? 'right' : 'wrong',
    correct: correct[index]!,
    ms,
    toolCalls: Array.from({ length: calls }, () => ({ name: 'mcp__ottawa__find_stop' })),
    inputTokens: 100,
    outputTokens: 10,
  })),
});

test('accuracy is the mean over runs, and each category counts its own questions', () => {
  const report = buildEvalReport(questions, [
    run('none', [true, false, false]),
    run('none', [false, false, false]),
    run('ottawa', [true, true, true], 4000, 2),
    run('ottawa', [true, true, false], 4000, 2),
  ])!;
  assert.deepEqual(report.without.accuracyPerRun, [1 / 3, 0]);
  assert.equal(report.without.accuracy, 1 / 6);
  assert.deepEqual(report.with.accuracyPerRun, [1, 2 / 3]);
  assert.deepEqual(report.with.byCategory['stop-code'], { correct: 2, total: 2 });
  assert.deepEqual(report.with.byCategory['routes'], { correct: 0.5, total: 1 });
  assert.deepEqual(report.without.byCategory['stop-code'], { correct: 0.5, total: 2 });
});

test('cost per question comes from every run of the arm', () => {
  const report = buildEvalReport(questions, [run('none', [false, false, false], 1000, 0), run('ottawa', [true, true, true], 4000, 2)])!;
  assert.equal(report.without.secondsPerQuestion, 1);
  assert.equal(report.with.secondsPerQuestion, 4);
  assert.equal(report.with.toolCallsPerQuestion, 2);
  assert.equal(report.without.toolCallsPerQuestion, 0);
  assert.equal(report.with.inputTokensPerQuestion, 100);
});

test('each question row says how many runs were right and shows the expected answer in words', () => {
  const report = buildEvalReport(questions, [run('none', [false, false, false]), run('ottawa', [true, true, false]), run('ottawa', [true, false, false])])!;
  assert.deepEqual(report.rows.map((row) => [row.id, row.without.right, row.with.right]), [['q1', 0, 2], ['q2', 0, 1], ['q3', 0, 0]]);
  assert.equal(report.rows[2]!.expected, '53, 80');
});

test('there is no report until both arms have a run', () => {
  assert.equal(buildEvalReport(questions, [run('none', [true, true, true])]), null);
  assert.equal(buildEvalReport(questions, []), null);
});

test('a result file for other questions, or another model, is refused', () => {
  const stale = run('ottawa', [true, true, true]);
  stale.results[0]!.id = 'q9';
  assert.throws(() => buildEvalReport(questions, [run('none', [false, false, false]), stale]), /question set/);
  assert.throws(() => buildEvalReport(questions, [{ ...run('none', [false, false, false]), model: 'other' }, run('ottawa', [true, true, true])]), /more than one model/);
});
