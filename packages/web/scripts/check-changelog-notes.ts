import { execFileSync } from 'node:child_process';
import { parseChangelog } from '../src/changelog.ts';
import { noteFor } from '../src/changelog-notes.ts';

const log = execFileSync('git', ['log', '--no-merges', '--format=%H%x09%cs%x09%s'], { encoding: 'utf8' });
const missing = parseChangelog(log).flatMap((day) => day.commits.filter((commit) => !noteFor(commit)));

if (missing.length > 0) {
  for (const commit of missing) {
    const key = commit.pullRequest != null ? `#${commit.pullRequest}` : commit.hash;
    console.error(`No changelog note for ${key}: ${commit.message}`);
  }
  process.exit(1);
}

console.log(`Every commit has a plain-language changelog note.`);
