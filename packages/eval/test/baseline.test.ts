import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { runSet, summarise, type Ask } from '../src/baseline.ts';
import type { Matcher, QuestionSet } from '../src/questions.ts';

const set = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'questions.json'), 'utf8')) as QuestionSet;

const written = (matcher: Matcher) => (matcher.kind === 'exact' ? matcher.value : matcher.items.join(', '));

test('the set has 36 distinct questions across every category and both languages', () => {
  assert.equal(set.questions.length, 36);
  assert.equal(new Set(set.questions.map((question) => question.id)).size, 36);
  assert.equal(new Set(set.questions.map((question) => question.question)).size, 36);
  assert.deepEqual([...new Set(set.questions.map((question) => question.category))].sort(), ['park-and-ride', 'route', 'routes', 'stop-code', 'stop-name', 'timetable']);
  assert.deepEqual([...new Set(set.questions.map((question) => question.language))].sort(), ['en', 'fr']);
});

test('a model that writes the stored answer scores every question, and one that is wrong scores none', async () => {
  const byQuestion = new Map(set.questions.map((question) => [question.question, question]));
  const oracle: Ask = async (text) => ({ text: `Looking it up.\nANSWER: ${written(byQuestion.get(text)!.expected)}`, toolCalls: [], toolResults: [], inputTokens: 10, outputTokens: 5 });
  const wrong: Ask = async () => ({ text: 'ANSWER: 9999', toolCalls: [], toolResults: [], inputTokens: 10, outputTokens: 5 });
  const silent: Ask = async () => ({ text: 'I am not sure.', toolCalls: [], toolResults: [], inputTokens: 10, outputTokens: 5 });

  assert.equal(summarise(await runSet(set, oracle)).correct, 36);
  assert.equal(summarise(await runSet(set, wrong)).correct, 0);
  const none = summarise(await runSet(set, silent));
  assert.deepEqual([none.correct, none.noAnswerLine], [0, 36]);
});

test('the summary counts each category and adds up tokens', async () => {
  const summary = summarise(await runSet(set, async () => ({ text: 'ANSWER: 3011', toolCalls: [{ name: 'find_stop', input: {} }], toolResults: [], inputTokens: 7, outputTokens: 3 })));
  assert.equal(summary.byCategory['stop-code']?.total, 4);
  assert.equal(summary.byCategory['stop-code']?.correct, 1);
  assert.equal(summary.toolCalls, 36);
  assert.equal(summary.inputTokens, 252);
  assert.equal(summary.outputTokens, 108);
});
