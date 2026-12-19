import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isPublicChange, parseChangelog, publicChangelog } from '../src/changelog.ts';
import { noteFor } from '../src/changelog-notes.ts';

const line = (title: string, date = '2026-12-18', hash = 'abc1234') => `${hash}\t${date}\t${title}`;
const only = (title: string) => parseChangelog(line(title))[0]!.commits[0]!;

test('a conventional title is split into its parts and its pull request', () => {
  assert.deepEqual(only('feat(web)!: drop the old map (#57)'), {
    hash: 'abc1234', type: 'feat', scope: 'web', breaking: true, subject: 'drop the old map', message: 'feat(web)!: drop the old map', pullRequest: 57,
  });
});

test('an older plain title is kept whole', () => {
  assert.deepEqual(only('Show live buses on the map'), {
    hash: 'abc1234', type: null, scope: null, breaking: false, subject: 'Show live buses on the map', message: 'Show live buses on the map', pullRequest: null,
  });
});

test('commits are grouped by day in the order of the log', () => {
  const days = parseChangelog([line('fix: b', '2026-12-18', 'b1'), line('fix: a', '2026-12-18', 'a1'), line('fix: z', '2026-12-17', 'c1'), ''].join('\r\n'));
  assert.deepEqual(days.map((day) => [day.date, day.commits.map((commit) => commit.hash)]), [['2026-12-18', ['b1', 'a1']], ['2026-12-17', ['c1']]]);
});

test('a line in another format is refused', () => {
  assert.throws(() => parseChangelog('fatal: not a git repository'), /Not a changelog line/);
});

test('a pull request note is found by its number', () => {
  const commit = only('feat(server): add service_status tool for live alerts by route (#75)');
  assert.equal(noteFor(commit)?.en, 'You can ask which OC Transpo routes have detours or disruptions, including whether Line 1 is running normally.');
});

test('a commit with no pull request is found by its hash', () => {
  const commit = parseChangelog(line('Show live buses on the map', '2026-12-17', 'f3d8108d1726174ad667d202005d376e5227237d'))[0]!.commits[0]!;
  assert.equal(noteFor(commit)?.en, 'You can see live buses on the map and ask where a bus is.');
});

test('a commit with no note returns null so the page can fall back to the subject', () => {
  assert.equal(noteFor(only('fix: something new')), null);
});

test('docs, tests, CI, and eval commits stay off the public changelog', () => {
  assert.equal(isPublicChange(only('docs: add screenshots (#84)')), false);
  assert.equal(isPublicChange(only('test(server): pin the alerts clock (#81)')), false);
  assert.equal(isPublicChange(only('ci: smoke test the live site (#89)')), false);
  assert.equal(isPublicChange(only('feat(eval): generate questions one tool at a time (#47)')), false);
  assert.equal(isPublicChange(only('feat(server): add service_status tool for live alerts by route (#75)')), true);
});

test('publicChangelog drops days that have only internal commits', () => {
  const days = publicChangelog(parseChangelog([
    line('docs: hide me', '2026-12-19', 'd1'),
    line('feat(web): show the board (#72)', '2026-12-18', 'f1'),
  ].join('\n')));
  assert.deepEqual(days.map((day) => [day.date, day.commits.map((commit) => commit.hash)]), [['2026-12-18', ['f1']]]);
});
