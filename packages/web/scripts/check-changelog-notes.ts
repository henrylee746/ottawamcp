import { execFileSync } from 'node:child_process';
import { parseChangelog } from '../src/changelog.ts';
import { noteFor } from '../src/changelog-notes.ts';

const git = (args: string[]) => execFileSync('git', args, { encoding: 'utf8' });

const log = git(['log', '--no-merges', '--format=%H%x09%cs%x09%s']);
let onMain: Set<string> | null = null;
try {
  onMain = new Set(git(['rev-list', '--no-merges', 'origin/main']).split(/\r?\n/).filter(Boolean));
} catch {
  onMain = null;
}

const missing = parseChangelog(log).flatMap((day) =>
  day.commits.filter((commit) => {
    if (noteFor(commit)) return false;
    // Squash merges add (#N). A branch commit without that suffix can wait for the pull request note.
    if (commit.pullRequest == null && onMain && !onMain.has(commit.hash)) return false;
    return true;
  }),
);

if (missing.length > 0) {
  for (const commit of missing) {
    const key = commit.pullRequest != null ? `#${commit.pullRequest}` : commit.hash;
    console.error(`No changelog note for ${key}: ${commit.message}`);
  }
  process.exit(1);
}

console.log(`Every commit has a plain-language changelog note.`);
