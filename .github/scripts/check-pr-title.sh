#!/usr/bin/env bash
# Usage: check-pr-title.sh "<title>". Fails unless the title is a conventional commit, which release-please reads.
set -euo pipefail

types='feat|fix|perf|revert|docs|chore|ci|test|refactor|style|build|deps'
if [[ ! "$1" =~ ^($types)(\([a-z0-9-]+\))?!?:\ [^\ ] ]]; then
  echo "::error::\"$1\" is not a conventional commit title. Write it as type(scope): subject, such as fix(server): handle an empty feed. Types: ${types//|/, }."
  exit 1
fi
