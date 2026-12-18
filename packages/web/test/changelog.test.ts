import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseChangelog } from '../src/changelog.ts';

const line = (title: string, date = '2026-12-18', hash = 'abc1234') => `${hash}\t${date}\t${title}`;
const only = (title: string) => parseChangelog(line(title))[0]!.commits[0]!;

test('a conventional title is split into its parts and its pull request', () => {
  assert.deepEqual(only('feat(web)!: drop the old map (#57)'), {
    hash: 'abc1234', type: 'feat', scope: 'web', breaking: true, subject: 'drop the old map', pullRequest: 57,
  });
});

test('an older plain title is kept whole', () => {
  assert.deepEqual(only('Show live buses on the map'), {
    hash: 'abc1234', type: null, scope: null, breaking: false, subject: 'Show live buses on the map', pullRequest: null,
  });
});

test('commits are grouped by day in the order of the log', () => {
  const days = parseChangelog([line('fix: b', '2026-12-18', 'b1'), line('fix: a', '2026-12-18', 'a1'), line('fix: z', '2026-12-17', 'c1'), ''].join('\r\n'));
  assert.deepEqual(days.map((day) => [day.date, day.commits.map((commit) => commit.hash)]), [['2026-12-18', ['b1', 'a1']], ['2026-12-17', ['c1']]]);
});

test('a line in another format is refused', () => {
  assert.throws(() => parseChangelog('fatal: not a git repository'), /Not a changelog line/);
});
