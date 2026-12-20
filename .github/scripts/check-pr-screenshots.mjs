#!/usr/bin/env node
// Usage: check-pr-screenshots.mjs
// Fails when a pull request changes UI files under packages/web without an embedded image
// in PR_BODY. Set CHANGED_FILES (newline-separated) to override git diff in tests.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const UI_PATTERNS = [
  /^packages\/web\/app\/(?!api\/|mcp\/).+\.(?:tsx|css|svg)$/,
  /^packages\/web\/src\/components\//,
  /^packages\/web\/src\/(?:[^/]*-)?copy\.ts$/,
];

const MARKDOWN_IMAGE = /!\[[^\]]*\]\(\s*[^\s)]+[^)]*\)/;
const HTML_IMAGE = /<img\b[^>]*\bsrc\s*=\s*(?:"[^"\s][^"]*"|'[^'\s][^']*'|[^\s>]+)/i;

export function uiFilesFrom(files) {
  return files.map((file) => file.trim()).filter((file) => file && UI_PATTERNS.some((pattern) => pattern.test(file)));
}

export function hasScreenshot(body) {
  const withoutComments = body.replace(/<!--[\s\S]*?-->/g, '');
  return MARKDOWN_IMAGE.test(withoutComments) || HTML_IMAGE.test(withoutComments);
}

export function checkPrScreenshots({ files, body }) {
  const uiFiles = uiFilesFrom(files);
  if (uiFiles.length === 0) return { ok: true, uiFiles, reason: 'No UI files changed.' };
  if (hasScreenshot(body)) return { ok: true, uiFiles, reason: 'PR description includes screenshot proof.' };
  return {
    ok: false,
    uiFiles,
    reason:
      `This PR changes ${uiFiles.length} UI file(s) under packages/web (${uiFiles.slice(0, 5).join(', ')}${uiFiles.length > 5 ? ', …' : ''}) ` +
      'but the PR description has no embedded screenshot. ' +
      'Capture desktop and mobile screenshots with .agents/skills/verify-ottawamcp/SKILL.md and embed them in the PR description as ![alt](url) or <img src="url">.',
  };
}

function readChangedFiles() {
  if (process.env.CHANGED_FILES !== undefined) {
    return process.env.CHANGED_FILES.split(/\r?\n/);
  }
  const base = process.env.BASE_SHA;
  const head = process.env.HEAD_SHA;
  if (!base || !head) {
    throw new Error('Set BASE_SHA and HEAD_SHA (or CHANGED_FILES).');
  }
  const out = execFileSync('git', ['diff', '--name-only', `${base}...${head}`], { encoding: 'utf8' });
  return out.split(/\r?\n/);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const result = checkPrScreenshots({ files: readChangedFiles(), body: process.env.PR_BODY ?? '' });
  if (!result.ok) {
    console.error(`::error::${result.reason}`);
    process.exit(1);
  }
  console.log(result.reason);
}
