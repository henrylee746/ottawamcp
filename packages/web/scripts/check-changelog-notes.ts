import { execFileSync } from 'node:child_process';
import { isPublicChange, parseChangelog } from '../src/changelog.ts';
import { noteFor } from '../src/changelog-notes.ts';

const git = (args: string[]) => execFileSync('git', args, { encoding: 'utf8' });

let onMain: Set<string> | null = null;
try {
  onMain = new Set(git(['rev-list', '--no-merges', 'origin/main']).split(/\r?\n/));
} catch {
}

const { PULL_REQUEST: number, PULL_REQUEST_TITLE: title = 'feat: this pull request' } = process.env;
const squashed = number ? `0\t1970-01-01\t${title} (#${number})\n` : '';

const missing = parseChangelog(squashed + git(['log', '--no-merges', '--format=%H%x09%cs%x09%s']))
  .flatMap((day) => day.commits)
  .filter((commit) => isPublicChange(commit) && !noteFor(commit) && (commit.pullRequest !== null || !onMain || onMain.has(commit.hash)));

for (const { pullRequest, hash, message } of missing) {
  console.error(`No changelog note for ${pullRequest === null ? hash : `#${pullRequest}`}: ${message}. Add one to packages/web/src/changelog-notes.ts.`);
}
if (missing.length > 0) process.exit(1);
console.log('Every public change has a plain-language changelog note.');
