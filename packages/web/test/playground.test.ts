import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { buildArguments, fieldsOf, startingValues } from '../src/playground.ts';
import { playgroundTools } from '../src/playground-tools.ts';
import { ToolRequest, type ToolName } from '../src/tools/caller.ts';

const MESSAGES = { required: 'required', number: 'number', json: 'json' };
const tool = (name: ToolName) => playgroundTools().find((candidate) => candidate.name === name)!;

describe('fieldsOf', () => {
  test('reads kinds, choices and limits from the schema and lists required fields first', () => {
    const fields = fieldsOf({
      required: ['stop_code'],
      properties: {
        language: { type: 'string', enum: ['en', 'fr'], default: 'en' },
        stop_code: { type: 'string', description: 'A stop.' },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 5 },
        nested: { type: 'object' },
      },
    });
    assert.deepEqual(fields.map((field) => [field.name, field.kind, field.required]), [
      ['stop_code', 'text', true],
      ['language', 'choice', false],
      ['limit', 'number', false],
      ['nested', 'json', false],
    ]);
    assert.deepEqual([fields[1]!.choices, fields[1]!.defaultText, fields[2]!.min, fields[2]!.max], [['en', 'fr'], 'en', 1, 20]);
  });
});

describe('buildArguments', () => {
  const fields = fieldsOf({ required: ['stop_code'], properties: { stop_code: { type: 'string' }, limit: { type: 'integer' }, park_and_ride: { type: 'boolean' }, from: { type: 'object' } } });

  test('leaves empty fields out and converts the rest', () => {
    assert.deepEqual(buildArguments(fields, { stop_code: ' 3011 ', limit: '3', park_and_ride: 'true', from: '{"stop_code":"3009"}' }, MESSAGES), {
      ok: true,
      arguments: { stop_code: '3011', limit: 3, park_and_ride: true, from: { stop_code: '3009' } },
    });
    assert.deepEqual(buildArguments(fields, { stop_code: '3011', limit: '' }, MESSAGES), { ok: true, arguments: { stop_code: '3011' } });
  });

  test('names each field that is empty, not a number or not JSON', () => {
    assert.deepEqual(buildArguments(fields, { limit: 'many', from: '{oops' }, MESSAGES), {
      ok: false,
      errors: { stop_code: 'required', limit: 'number', from: 'json' },
    });
    for (const nonFinite of ['Infinity', '-Infinity']) {
      assert.deepEqual(buildArguments(fields, { stop_code: '3011', limit: nonFinite }, MESSAGES), {
        ok: false,
        errors: { limit: 'number' },
      });
    }
  });
});

describe('the playground tools', () => {
  test('there is one for every tool the page can call', () => {
    const callable = ToolRequest.options.map((option) => option.shape.tool.value).sort();
    assert.deepEqual(playgroundTools().map((candidate) => candidate.name).sort(), callable);
  });

  test('each example is accepted by the tool it belongs to, through the same form code', () => {
    for (const { name, fields, example } of playgroundTools()) {
      const built = buildArguments(fields, startingValues(example), MESSAGES);
      assert.equal(built.ok, true, name);
      if (built.ok) assert.equal(ToolRequest.safeParse({ tool: name, arguments: built.arguments }).success, true, name);
    }
  });

  test('commute_advice keeps its places as JSON and next_departures needs a stop code', () => {
    assert.equal(tool('commute_advice').fields.find((field) => field.name === 'from')?.kind, 'json');
    assert.deepEqual(tool('next_departures').fields.filter((field) => field.required).map((field) => field.name), ['stop_code']);
  });
});
