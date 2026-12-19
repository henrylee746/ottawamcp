#!/usr/bin/env node
// Decides what to do about a commit whose deploy failed the smoke test. See docs/auto-merge.md.
//
//   node .github/scripts/revert-plan.mjs --sha <sha> --tip <sha of main> --subject "<commit subject>" [--files "a\nb"]
//
// Prints { action, reason }. `revert` means open a revert PR. `issue` means a person decides, and nothing is reverted.

import { fileURLToPath } from 'node:url';

const RELEASE_SUBJECT = /^chore(\([^)]*\))?: release\b/;
const RELEASE_FILES = /(^|\/)(CHANGELOG\.md|\.release-please-manifest\.json)$/;
const REVERT_SUBJECT = /^revert\b/i;

export function planRevert({ sha, tip, subject, files = [] }) {
  if (RELEASE_SUBJECT.test(subject) || files.some((file) => RELEASE_FILES.test(file))) {
    return { action: 'issue', reason: 'it is a release commit, and a person decides whether to undo a release' };
  }
  if (REVERT_SUBJECT.test(subject)) {
    return { action: 'issue', reason: 'it is already a revert, so reverting it again could loop' };
  }
  if (sha !== tip) {
    return { action: 'issue', reason: 'main has moved past it, so the failure may belong to a later commit' };
  }
  return { action: 'revert', reason: 'it is the tip of main, and not a release or a revert' };
}

function main(argv) {
  const flag = (name) => argv[argv.indexOf(name) + 1];
  const plan = planRevert({
    sha: flag('--sha'),
    tip: flag('--tip'),
    subject: flag('--subject') ?? '',
    files: (argv.includes('--files') ? flag('--files') : '').split('\n').filter(Boolean),
  });
  console.log(JSON.stringify(plan));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
