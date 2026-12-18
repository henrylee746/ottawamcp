import assert from 'node:assert/strict';
import { test } from 'node:test';
import { generateSet, parseGenerated, screen, type Candidate } from '../src/generate.ts';

const exact = (category: string, question: string, value: string): Candidate => ({ category, question, expected: { kind: 'exact', value } });

const evidence = ['Biscuit: a three-legged corgi owned by Marguerite Oyelaran', 'Biscuit, Quill'];

test('the final json block is read and a malformed entry costs only itself', () => {
  const reply = [
    'Here is a draft:',
    '```json\n{"about":"draft","questions":[]}\n```',
    'Final:',
    '```json',
    JSON.stringify({
      about: 'a pet registry',
      questions: [
        { tools: ['get_pet'], question: 'Who owns Biscuit?', expected: { kind: 'exact', value: 'Marguerite Oyelaran' } },
        { tools: ['get_pet'], question: 'No answer here', expected: { kind: 'exact' } },
        { tools: [], question: 'No tool', expected: { kind: 'exact', value: 'x' } },
        { tools: ['list_pets'], question: 'Name every pet.', expected: { kind: 'set', items: ['Biscuit', 'Quill'] } },
      ],
    }),
    '```',
  ].join('\n');
  const parsed = parseGenerated(reply);
  assert.equal(parsed.about, 'a pet registry');
  assert.deepEqual(parsed.candidates.map((candidate) => [candidate.category, candidate.question]), [['get_pet', 'Who owns Biscuit?'], ['list_pets', 'Name every pet.']]);
  assert.equal(parsed.malformed, 2);
});

test('a reply with no json, or json without an about phrase, is an error', () => {
  assert.throws(() => parseGenerated('I could not do it.'), /did not end with a json block/);
  assert.throws(() => parseGenerated('```json\n{"questions":[]}\n```'), /needs an "about"/);
});

test('an answer that no tool returned is dropped, whether the model invented it or worked it out', () => {
  const { questions, dropped } = screen(
    [exact('get_pet', 'Who owns Biscuit?', 'Marguerite Oyelaran'), exact('get_pet', 'Who owns Quill?', 'Priya Natarajan'), exact('list_pets', 'How many pets are registered?', '2')],
    evidence,
    10,
  );
  assert.deepEqual(questions.map((question) => question.question), ['Who owns Biscuit?']);
  assert.deepEqual(dropped.map((item) => item.reason), ['the answer is in no tool result', 'the answer is in no tool result']);
});

test('a question that holds its answer, or repeats an earlier one, is dropped', () => {
  const { questions, dropped } = screen(
    [exact('get_pet', 'Is Marguerite Oyelaran the owner of Biscuit? Give her name.', 'Marguerite Oyelaran'), exact('get_pet', 'Who owns Biscuit?', 'Marguerite Oyelaran'), exact('get_pet', 'Who owns Biscuit?', 'Marguerite Oyelaran')],
    evidence,
    10,
  );
  assert.equal(questions.length, 1);
  assert.deepEqual(dropped.map((item) => item.reason), ['the question contains its answer', 'a duplicate']);
});

test('a question that gives away any one item of its answer is dropped', () => {
  const given = { category: 'get_pet', question: 'Which pet is three-legged, and who owns it?', expected: { kind: 'contains' as const, items: ['three-legged', 'Marguerite Oyelaran'] } };
  const { questions, dropped } = screen([given], evidence, 10);
  assert.equal(questions.length, 0);
  assert.deepEqual(dropped.map((item) => item.reason), ['the question contains its answer']);
});

test('a set answer needs every item in the tool results, and the set stops at the count with numbered ids', () => {
  const candidates: Candidate[] = [
    { category: 'list_pets', question: 'Name every pet.', expected: { kind: 'set', items: ['Biscuit', 'Quill'] } },
    { category: 'list_pets', question: 'Name a pet with a rabbit too.', expected: { kind: 'set', items: ['Biscuit', 'Thumper'] } },
    exact('get_pet', 'Who owns Biscuit?', 'Marguerite Oyelaran'),
    exact('get_pet', 'What does Biscuit lack?', 'three-legged'),
  ];
  const { questions, dropped } = screen(candidates, evidence, 2);
  assert.deepEqual(questions.map((question) => question.id), ['q01', 'q02']);
  assert.deepEqual(questions.map((question) => question.category), ['list_pets', 'get_pet']);
  assert.equal(dropped.length, 1);
});

test('generation asks the model once, with the tools listed, and builds the set from its reply', async () => {
  const asked: string[] = [];
  const reply = '```json\n' + JSON.stringify({ about: 'a pet registry', questions: [{ tools: ['mcp__pets__get_pet'], question: 'Who owns Biscuit?', expected: { kind: 'exact', value: 'Marguerite Oyelaran' } }] }) + '\n```';
  const generated = await generateSet({
    ask: async (request) => (asked.push(request), { text: reply, toolCalls: [{ name: 'get_pet', input: {} }], toolResults: evidence, inputTokens: 1, outputTokens: 1 }),
    tools: [{ name: 'get_pet', description: 'Looks up a pet.\nMore detail.', readOnly: true }],
    count: 2,
    server: 'pets',
  });
  assert.equal(asked.length, 1);
  assert.match(asked[0]!, /- get_pet: Looks up a pet\.\n/);
  assert.match(asked[0]!, /Write 3 questions/);
  assert.equal(generated.set.about, 'a pet registry');
  assert.equal(generated.set.feed['server'], 'pets');
  assert.equal(generated.set.questions.length, 1);
  assert.equal(generated.set.questions[0]?.category, 'get_pet');
  assert.equal(generated.toolCalls, 1);
});
