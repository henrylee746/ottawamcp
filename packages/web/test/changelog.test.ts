import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  changeGroup,
  groupChangelogByMonth,
  groupDayCommits,
  isPublicChange,
  matchesScope,
  parseChangelog,
  publicChangelog,
} from '../src/changelog.ts';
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

test('changeGroup maps fix to fixed, perf to improved, and feat or untyped to new', () => {
  assert.equal(changeGroup(only('fix(web): repair search (#1)')), 'fixed');
  assert.equal(changeGroup(only('perf(server): cache trips (#2)')), 'improved');
  assert.equal(changeGroup(only('feat(web): add map (#3)')), 'new');
  assert.equal(changeGroup(only('Show live buses on the map')), 'new');
});

test('groupDayCommits orders groups new, improved, fixed and omits empty groups', () => {
  const commits = [
    only('fix: second bug'),
    only('feat: first feature'),
    only('fix: third bug'),
  ];
  const groups = groupDayCommits(commits);
  assert.deepEqual(
    groups.map(({ group, commits: list }) => [group, list.map((commit) => commit.subject)]),
    [
      ['new', ['first feature']],
      ['fixed', ['second bug', 'third bug']],
    ],
  );
});

test('matchesScope filters web, server, and comma-separated scopes', () => {
  const web = only('feat(web): ui');
  const server = only('feat(server): tool');
  const both = only('feat(web,server): shared');
  const unscoped = only('feat: root');
  assert.equal(matchesScope(web, 'all'), true);
  assert.equal(matchesScope(unscoped, 'all'), true);
  assert.equal(matchesScope(web, 'web'), true);
  assert.equal(matchesScope(web, 'server'), false);
  assert.equal(matchesScope(server, 'server'), true);
  assert.equal(matchesScope(both, 'web'), true);
  assert.equal(matchesScope(both, 'server'), true);
  assert.equal(matchesScope(unscoped, 'web'), false);
});

test('groupChangelogByMonth groups days by YYYY-MM preserving order and summing counts', () => {
  const days = parseChangelog([
    line('feat: newest', '2026-12-22', 'a1'),
    line('fix: same month', '2026-12-01', 'a2'),
    line('feat: earlier month', '2026-11-15', 'b1'),
  ].join('\n'));
  const months = groupChangelogByMonth(days);
  assert.deepEqual(
    months.map(({ month, updateCount, days: monthDays }) => [month, updateCount, monthDays.map((day) => day.date)]),
    [
      ['2026-12', 2, ['2026-12-22', '2026-12-01']],
      ['2026-11', 1, ['2026-11-15']],
    ],
  );
});

/** Runs the check that CI runs, in a repository whose only commit is `title`. */
function checkNotes(title: string, pullRequest: { PULL_REQUEST?: string; PULL_REQUEST_TITLE?: string } = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'changelog-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd });
    execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', 'commit', '-q', '--no-gpg-sign', '--allow-empty', '-m', title], { cwd });
    const script = join(import.meta.dirname, '../scripts/check-changelog-notes.ts');
    return spawnSync(process.execPath, [script], { cwd, encoding: 'utf8', env: { ...process.env, PULL_REQUEST: '', PULL_REQUEST_TITLE: undefined, ...pullRequest } });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

test('the check fails for a public change without a note, and only for a public one', () => {
  const missing = checkNotes('feat(web): show something new (#99999)');
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /No changelog note for #99999: feat\(web\): show something new/);
  assert.equal(checkNotes('chore: tidy up (#99999)').status, 0);
  assert.equal(checkNotes('feat(server): add service_status tool for live alerts by route (#75)').status, 0);
});

test('a pull request needs a note under its own number when its title is public', () => {
  const own = checkNotes('docs: start', { PULL_REQUEST: '99999', PULL_REQUEST_TITLE: 'fix(web): stop the flicker' });
  assert.equal(own.status, 1);
  assert.match(own.stderr, /#99999/);
  assert.equal(checkNotes('docs: start', { PULL_REQUEST: '99999', PULL_REQUEST_TITLE: 'refactor(web): share a hook' }).status, 0);
  assert.equal(checkNotes('docs: start', { PULL_REQUEST: '99999' }).status, 1);
});
