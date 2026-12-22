#!/usr/bin/env bash
# release-please bumps package.json versions but leaves bun.lock alone, so update it on each open release branch.
set -euo pipefail

branches=$(git ls-remote --heads origin 'release-please--*' | sed 's|.*refs/heads/||')

for branch in $branches; do
  git fetch --quiet origin "$branch"
  git checkout --quiet --force --detach FETCH_HEAD
  bun install --lockfile-only
  if git diff --quiet -- bun.lock; then
    echo "$branch: bun.lock is up to date"
    continue
  fi
  git commit --quiet -m 'chore: update bun.lock' -- bun.lock
  git push --quiet origin "HEAD:refs/heads/$branch"
  echo "$branch: updated bun.lock"
done
