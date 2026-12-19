import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_FILES, decideTier } from './pr-tier.mjs';

const tier = (title, files, extra = {}) => decideTier({ title, files, base: 'main', ...extra });
const manualBecause = (result, text) => {
  assert.equal(result.tier, 'manual');
  assert.ok(result.reasons.some((reason) => reason.includes(text)), `no reason mentions "${text}": ${result.reasons}`);
};

test('a docs PR that edits only docs is auto', () => {
  const result = tier('docs: explain the limits', ['docs/limits.md', 'README.md']);
  assert.equal(result.tier, 'auto');
  assert.equal(result.reasons.length, 2);
});

test('a docs PR that adds screenshots is auto, but an svg is not', () => {
  assert.equal(tier('docs: add screenshots', ['README.md', 'assets/shot.webp', 'docs/a.png']).tier, 'auto');
  manualBecause(tier('docs: add an icon', ['assets/icon.svg']), 'not on the allowlist');
});

test('a test PR that edits only tests is auto', () => {
  assert.equal(tier('test(server): pin the clock', ['packages/server/test/commute.test.ts']).tier, 'auto');
});

test('a chore that edits .gitignore is auto', () => {
  assert.equal(tier('chore: ignore a cache', ['.gitignore']).tier, 'auto');
});

test('feat and fix stay manual even when they only touch docs', () => {
  manualBecause(tier('feat(web): a thing', ['docs/tools.md']), 'type feat');
  manualBecause(tier('fix(server): a thing', ['docs/tools.md']), 'type fix');
  manualBecause(tier('refactor: a thing', ['docs/tools.md']), 'type refactor');
});

test('a breaking marker is manual', () => {
  manualBecause(tier('docs!: drop a page', ['docs/a.md']), 'breaking');
});

test('a title that is not a conventional commit is manual', () => {
  manualBecause(tier('Update docs', ['docs/a.md']), 'not a conventional commit');
});

test('the deploy job edit that CI missed is manual', () => {
  manualBecause(tier('ci: add the Node matrix', ['.github/workflows/ci.yml']), '.github/');
});

test('the scripts that decide the tier are manual', () => {
  manualBecause(tier('test: more cases', ['.github/scripts/pr-tier.test.mjs']), '.github/');
});

test('lockfiles, package.json, deploy and release config are manual', () => {
  const cases = [
    ['bun.lock', 'lockfile'],
    ['packages/web/package.json', 'package.json'],
    ['Dockerfile', 'Dockerfile'],
    ['.dockerignore', 'dockerignore'],
    ['fly.toml', 'fly.toml'],
    ['release-please-config.json', 'release config'],
    ['.release-please-manifest.json', 'release config'],
    ['packages/server/CHANGELOG.md', 'changelog'],
    ['packages/server/server.json', 'Registry'],
    ['AGENTS.md', 'agent instructions'],
    ['.agents/skills/verify-ottawamcp/SKILL.md', 'agent skills'],
  ];
  for (const [path, text] of cases) manualBecause(tier('chore: tidy', ['docs/a.md', path]), text);
});

test('package source is manual for any type', () => {
  manualBecause(tier('chore: tidy', ['packages/server/src/server.ts']), 'package source');
  manualBecause(tier('test: tidy', ['packages/web/src/trip-url.test.ts']), 'package source');
});

test('a path nobody classified is manual', () => {
  manualBecause(tier('chore: add a script', ['scripts/run.sh']), 'not on the allowlist');
});

test('a release PR is manual by title, by branch and by files', () => {
  manualBecause(tier('chore(main): release server 0.5.0', ['docs/a.md']), 'release PR');
  manualBecause(tier('docs: x', ['docs/a.md'], { head: 'release-please--branches--main--components--server' }), 'release PR');
  manualBecause(tier('chore: x', ['packages/server/CHANGELOG.md', '.release-please-manifest.json']), 'changelog');
});

test('a PR into another branch is manual', () => {
  manualBecause(tier('docs: x', ['docs/a.md'], { base: 'docs/other' }), 'not main');
});

test('no files and too many files are manual', () => {
  manualBecause(tier('docs: x', []), 'no changed files');
  const many = Array.from({ length: MAX_FILES + 1 }, (_, index) => `docs/page-${index}.md`);
  manualBecause(tier('docs: x', many), 'more than');
  assert.equal(tier('docs: x', many.slice(0, MAX_FILES)).tier, 'auto');
});

test('a rename out of a denied path is caught through the old path', () => {
  manualBecause(tier('docs: move it', ['docs/fly.md', 'fly.toml']), 'fly.toml');
});

test('windows separators and ./ prefixes are normalized', () => {
  manualBecause(tier('chore: x', ['.github\\workflows\\ci.yml']), '.github/');
  assert.equal(tier('docs: x', ['.\\docs\\a.md']).tier, 'auto');
});

test('every denied path is reported, not just the first', () => {
  const result = tier('chore: x', ['Dockerfile', 'fly.toml']);
  assert.equal(result.reasons.length, 2);
});
