import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerLine, grade } from '../src/score.ts';

test('the last ANSWER line is the answer, in either language and with markdown around it', () => {
  assert.equal(answerLine('I think 3011.\nANSWER: 3011'), '3011');
  assert.equal(answerLine('Answer: 1\nOn reflection:\n**Answer:** 2'), '2');
  assert.equal(answerLine('RÉPONSE : 3023'), '3023');
  assert.equal(answerLine('It is probably 3011.'), null);
});

test('an exact answer ignores case, accents and punctuation but not content', () => {
  const matcher = { kind: 'exact', value: "TUNNEY'S PASTURE" } as const;
  assert.ok(grade(matcher, 'ANSWER: Tunney’s Pasture').correct);
  assert.ok(!grade(matcher, 'ANSWER: Tunney Pasture').correct);
  assert.ok(!grade({ kind: 'exact', value: '3011' }, 'ANSWER: 30110').correct);
});

test('times compare as written once the hour is padded', () => {
  const matcher = { kind: 'exact', value: '05:12' } as const;
  assert.ok(grade(matcher, 'ANSWER: 5:12').correct);
  assert.ok(!grade(matcher, 'ANSWER: 05:21').correct);
});

test('a set needs every item and nothing else, in any order', () => {
  const matcher = { kind: 'set', items: ['44', '92'] } as const;
  assert.ok(grade(matcher, 'ANSWER: 92, 44').correct);
  assert.ok(grade(matcher, 'ANSWER: 44 et 92').correct);
  assert.ok(!grade(matcher, 'ANSWER: 44').correct);
  assert.ok(!grade(matcher, 'ANSWER: 44, 92, 93').correct);
});

test('contains needs whole words, so Lees is not Leeson', () => {
  const matcher = { kind: 'contains', items: ['Lees', 'Bayshore'] } as const;
  assert.ok(grade(matcher, 'ANSWER: Lees <> Bayshore').correct);
  assert.ok(!grade(matcher, 'ANSWER: Leeson to Bayshore').correct);
});

test('a reply with no ANSWER line is wrong even when the right words are in it', () => {
  const result = grade({ kind: 'exact', value: '3011' }, 'The code is 3011.');
  assert.deepEqual(result, { answer: null, correct: false });
});
