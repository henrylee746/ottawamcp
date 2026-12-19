#!/usr/bin/env node
// Decides whether a PR may auto-merge, from its title and the paths it changes. See docs/auto-merge.md.
//
//   node .github/scripts/pr-tier.mjs --pr 83 [--repo owner/name]   fetch the PR with gh, print the decision as JSON
//   echo '{"title":"docs: x","files":["docs/a.md"]}' | node .github/scripts/pr-tier.mjs --stdin
//
// The decision is pure (decideTier). Only the CLI below talks to GitHub.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const AUTO_TYPES = ['docs', 'test', 'chore', 'ci'];
export const MAX_FILES = 25;

// Named so the reasons are readable. Checked before the allowlist, so a denied path never passes as docs or a test.
const DENIED = [
  [/^\.github\//, '.github/ (workflows, and the scripts that decide the tier)'],
  [/(^|\/)bun\.lock$/, 'a lockfile'],
  [/(^|\/)package\.json$/, 'a package.json (versions, dependencies, scripts)'],
  [/(^|\/)Dockerfile[^/]*$/, 'deploy config (Dockerfile)'],
  [/^\.dockerignore$/, 'deploy config (.dockerignore)'],
  [/(^|\/)fly\.toml$/, 'deploy config (fly.toml)'],
  [/(^|\/)release-please-config\.json$/, 'release config'],
  [/(^|\/)\.release-please-manifest\.json$/, 'release config'],
  [/(^|\/)CHANGELOG\.md$/, 'a changelog (release-please writes it)'],
  [/(^|\/)server\.json$/, 'the MCP Registry manifest'],
  [/^(AGENTS|CLAUDE)\.md$/, 'agent instructions'],
  [/^\.agents\//, 'agent skills'],
  [/^packages\/[^/]+\/src\//, 'package source'],
];

const ALLOWED = [
  /^docs\//,
  /\.md$/,
  /^(assets|docs)\/.*\.(png|jpe?g|webp|gif)$/, // README screenshots. Not SVG, which can carry script
  /^packages\/[^/]+\/test\//,
  /\.test\.[cm]?[jt]s$/,
  /^\.gitignore$/,
];

const TITLE = /^([a-z]+)(?:\(([^)]*)\))?(!)?: (.+)$/;
const RELEASE_TITLE = /^chore(\([^)]*\))?: release\b/;

const normalize = (path) => path.replaceAll('\\', '/').replace(/^\.\//, '');

/**
 * @param {{ title: string, files: string[], base?: string, head?: string }} pr
 *   `files` holds every changed path, and the old path of a rename.
 * @returns {{ tier: 'auto' | 'manual', reasons: string[] }}
 */
export function decideTier({ title, files, base, head }) {
  const manual = [];
  const parsed = TITLE.exec(title ?? '');
  if (!parsed) {
    manual.push('the title is not a conventional commit');
  } else {
    const [, type, , breaking] = parsed;
    if (!AUTO_TYPES.includes(type)) manual.push(`type ${type} is not one of ${AUTO_TYPES.join(', ')}`);
    if (breaking) manual.push('the title marks a breaking change');
  }
  if (RELEASE_TITLE.test(title ?? '') || (head ?? '').startsWith('release-please--')) {
    manual.push('this is a release PR, and a person merges those');
  }
  if (base !== undefined && base !== 'main') manual.push(`it targets ${base}, not main`);

  const paths = [...new Set((files ?? []).map(normalize))];
  if (paths.length === 0) manual.push('no changed files to check');
  if (paths.length > MAX_FILES) manual.push(`${paths.length} files is more than ${MAX_FILES}`);
  for (const path of paths) {
    const denied = DENIED.find(([pattern]) => pattern.test(path));
    if (denied) manual.push(`${path} is ${denied[1]}`);
    else if (!ALLOWED.some((pattern) => pattern.test(path))) manual.push(`${path} is not on the allowlist`);
  }

  if (manual.length > 0) return { tier: 'manual', reasons: manual };
  return {
    tier: 'auto',
    reasons: [`type ${parsed[1]} is auto-eligible`, `${paths.length} file(s), all on the allowlist, none denied`],
  };
}

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
}

function fetchPr(number, repo) {
  const slug = repo ?? process.env.GITHUB_REPOSITORY ?? '{owner}/{repo}';
  const pr = JSON.parse(gh(['api', `repos/${slug}/pulls/${number}`]));
  const files = gh([
    'api',
    '--paginate',
    `repos/${slug}/pulls/${number}/files`,
    '--jq',
    '.[] | .filename, (.previous_filename // empty)',
  ])
    .split('\n')
    .filter(Boolean);
  return { title: pr.title, files, base: pr.base.ref, head: pr.head.ref };
}

function main(argv) {
  const flag = (name) => {
    const index = argv.indexOf(name);
    return index === -1 ? undefined : argv[index + 1];
  };
  let pr;
  if (argv.includes('--stdin')) pr = JSON.parse(readFileSync(0, 'utf8'));
  else if (flag('--pr')) pr = fetchPr(flag('--pr'), flag('--repo'));
  else {
    console.error('Usage: pr-tier.mjs --pr <number> [--repo owner/name] | --stdin');
    process.exit(2);
  }
  console.log(JSON.stringify({ title: pr.title, ...decideTier(pr) }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
