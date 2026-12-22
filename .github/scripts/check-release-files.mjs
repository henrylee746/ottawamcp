#!/usr/bin/env node
// Usage: check-release-files.mjs
// Fails when a pull request edits a file the release pull request owns. Reads BASE_SHA, HEAD_SHA and HEAD_REF.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export function releaseEditsIn(diff) {
  const found = [];
  let file = '';
  for (const line of diff.split(/\r?\n/)) {
    const header = line.match(/^diff --git a\/.+ b\/(.+)$/);
    if (header) {
      file = header[1];
      if (/(^|\/)CHANGELOG\.md$/.test(file)) found.push(file);
      continue;
    }
    // A new package.json or server.json brings its first version with it. Only a changed one is a release edit.
    if (/^packages\/[^/]+\/(package|server)\.json$/.test(file) && /^-\s*"version"\s*:/.test(line)) {
      found.push(`${file} (version)`);
    }
  }
  return [...new Set(found)];
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { BASE_SHA: base, HEAD_SHA: head, HEAD_REF: ref = '' } = process.env;
  if (!base || !head) throw new Error('Set BASE_SHA and HEAD_SHA.');
  const diff = execFileSync('git', ['diff', `${base}...${head}`], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const edits = ref.startsWith('release-please--') ? [] : releaseEditsIn(diff);
  if (edits.length > 0) {
    console.error(`::error::Package versions and CHANGELOG.md belong to the release pull request. Undo: ${edits.join(', ')}.`);
    process.exit(1);
  }
  console.log('No hand edits to release-owned files.');
}
