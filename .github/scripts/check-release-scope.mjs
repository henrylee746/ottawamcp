#!/usr/bin/env node
// Usage: check-release-scope.mjs
// Fails when a title scoped to one part of the repo would release another part's package. Reads TITLE, BASE_SHA and HEAD_SHA.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const { packages } = JSON.parse(readFileSync(new URL('../../release-please-config.json', import.meta.url), 'utf8'));

export function unnamedReleases(title, files) {
  const [, type, scope, breaking] = title.match(/^([a-z]+)(?:\(([^)]+)\))?(!)?:/) ?? [];
  if (!scope || !(breaking || ['feat', 'fix', 'perf', 'revert'].includes(type))) return [];
  return Object.entries(packages)
    .filter(([path, { component }]) => component !== scope && files.some((file) => file.startsWith(`${path}/`)))
    .map(([, { component }]) => component);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { TITLE: title, BASE_SHA: base, HEAD_SHA: head } = process.env;
  if (!title || !base || !head) throw new Error('Set TITLE, BASE_SHA and HEAD_SHA.');
  const files = execFileSync('git', ['diff', '--name-only', '--no-renames', `${base}...${head}`], { encoding: 'utf8' }).split(/\r?\n/);
  const released = unnamedReleases(title, files);
  if (released.length > 0) {
    console.error(
      `::error::"${title}" would also release ${released.join(' and ')}, because it edits files in that package. ` +
        'Move those edits to their own pull request. If the release is intended, use that package as the scope, or no scope for several packages.',
    );
    process.exit(1);
  }
  console.log('The title names every package it releases.');
}
