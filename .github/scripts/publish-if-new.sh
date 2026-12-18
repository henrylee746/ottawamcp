#!/usr/bin/env bash
# Publishes the package in the folder given as $1 when its package.json version is not on npm yet.
# DRY_RUN=1 says what it would do and publishes nothing.
set -euo pipefail

dir=${1:?usage: publish-if-new.sh <package folder>}
name=$(node -p "require('./$dir/package.json').name")
version=$(node -p "require('./$dir/package.json').version")

# Only a 404 means "not published". Any other failure, such as a network error, must stop the run and not publish.
if listed=$(npm view "$name@$version" version 2>&1); then
  echo "$name@$version is already on npm. Nothing to publish."
  exit 0
elif ! grep -q "E404" <<<"$listed"; then
  echo "Could not check npm for $name@$version:" >&2
  echo "$listed" >&2
  exit 1
fi

if [ "${DRY_RUN:-}" = "1" ]; then
  echo "Would publish $name@$version."
  exit 0
fi

echo "Publishing $name@$version."
cd "$dir"
npm publish --provenance --access public
