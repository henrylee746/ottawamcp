import { execFileSync } from 'node:child_process';
import { parseChangelog } from '../src/changelog.ts';
import { CHANGELOG_NOTES, noteFor } from '../src/changelog-notes.ts';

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

// CI sets PULL_REQUEST on pull request runs. The squash commit that lands on main is `(#N)`, so a pull
// request without a note under its own number would pass here and then fail on main.
const pullRequest = Number.parseInt(process.env.PULL_REQUEST ?? '', 10);
const ownNoteMissing = Number.isInteger(pullRequest) && !CHANGELOG_NOTES[`#${pullRequest}`];

if (missing.length > 0 || ownNoteMissing) {
  for (const commit of missing) {
    const key = commit.pullRequest != null ? `#${commit.pullRequest}` : commit.hash;
    console.error(`No changelog note for ${key}: ${commit.message}`);
  }
  if (ownNoteMissing) {
    console.error(`No changelog note for #${pullRequest}: add one to packages/web/src/changelog-notes.ts before merging.`);
  }
  process.exit(1);
}

console.log(`Every commit has a plain-language changelog note.`);
