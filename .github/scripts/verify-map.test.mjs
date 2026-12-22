import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const map = new URL('../../.agents/skills/verify-ottawamcp/features/', import.meta.url);
const read = (name) => readFileSync(new URL(name, map), 'utf8').replace(/\r\n/g, '\n');
const features = readdirSync(map).filter((name) => name.endsWith('.md') && name !== 'README.md').sort();
const sections = ['Sub-features', 'How to get to it (user POV)', 'Driving it with control-ottawamcp', 'Gotchas'];

test('the feature index links every feature file once and nothing else', () => {
  const linked = [...read('README.md').matchAll(/^- \[[^\]]+\]\(\.\/([^)]+)\)/gm)].map((match) => match[1]).sort();
  assert.deepEqual(linked, features);
});

for (const name of features) {
  test(`${name} has a title, a summary and the four sections`, () => {
    const text = read(name);
    assert.match(text, /^# .+\n\n(?!#)\S/, 'Start with "# Title", a blank line, then one paragraph for the user.');
    // A fenced block can hold lines that start with "#".
    const prose = text.replace(/^ *```[\s\S]*?^ *```$/gm, '');
    assert.deepEqual([...prose.matchAll(/^## (.+)$/gm)].map((match) => match[1]), sections);
    assert.match(prose, /^## Driving it with control-ottawamcp\n\nPreconditions:/m);
  });
}
