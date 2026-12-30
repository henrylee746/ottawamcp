#!/usr/bin/env node
// Usage: check-pr-screenshots.mjs
// Fails when a pull request changes UI files under packages/web and PR_BODY embeds no desktop or no mobile
// screenshot. A change to a copy file needs both sizes in English and in French.
// Reads PR_BODY, BASE_SHA and HEAD_SHA. CHANGED_FILES (newline-separated) replaces the two SHAs.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const COPY_FILE = /^packages\/web\/src\/(?:[^/]*-)?copy\.ts$/;
const UI_PATTERNS = [
  /^packages\/web\/app\/(?!api\/|mcp\/).+\.(?:tsx|css|svg)$/,
  /^packages\/web\/src\/components\//,
  COPY_FILE,
];

const MARKDOWN_IMAGE = /!\[(?<alt>[^\]]*)\]\(\s*(?<url>[^\s)]+)[^)]*\)/g;
const HTML_IMAGE = /(?<tag><img\b[^>]*\bsrc\s*=\s*["']?(?<url>[^"'\s>]+)[^>]*>)/gi;

export function uiFilesFrom(files) {
  return files.map((file) => file.trim()).filter((file) => file && UI_PATTERNS.some((pattern) => pattern.test(file)));
}

const DESKTOP = /\bdesktop\b/i;
const MOBILE = /\b(?:mobile|phone)\b/i;
const FRENCH = /\b(?:french|français|fr)\b/iu;

function screenshotLabels(body) {
  const shown = body.replace(/<!--[\s\S]*?-->/g, '');
  const images = [...shown.matchAll(MARKDOWN_IMAGE), ...shown.matchAll(HTML_IMAGE)];
  return images.map(({ groups }) => `${groups.alt ?? /\balt\s*=\s*(["'])(.*?)\1/i.exec(groups.tag)?.[2] ?? ''} ${fileName(groups.url)}`);
}

const fileName = (url) => url.replace(/[?#].*$/, '').split('/').at(-1).replaceAll(/[_-]/g, ' ');

function missingScreenshots({ body, needsFrench }) {
  const labels = screenshotLabels(body);
  const sizes = [
    ['desktop', labels.filter((label) => DESKTOP.test(label) && !MOBILE.test(label))],
    ['mobile', labels.filter((label) => MOBILE.test(label) && !DESKTOP.test(label))],
  ];
  return sizes.flatMap(([size, shots]) => {
    if (!needsFrench) return shots.length > 0 ? [] : [size];
    const french = shots.filter((label) => FRENCH.test(label)).length;
    return [...(shots.length > french ? [] : [`${size} English`]), ...(french > 0 ? [] : [`${size} French`])];
  });
}

export function checkPrScreenshots({ files, body }) {
  const uiFiles = uiFilesFrom(files);
  if (uiFiles.length === 0) return { ok: true, uiFiles, reason: 'No UI files changed.' };
  const needsFrench = uiFiles.some((file) => COPY_FILE.test(file));
  const missing = missingScreenshots({ body, needsFrench });
  if (missing.length === 0) return { ok: true, uiFiles, reason: 'PR description includes screenshot proof.' };
  return {
    ok: false,
    uiFiles,
    reason:
      `This PR changes ${uiFiles.length} UI file(s) under packages/web (${uiFiles.slice(0, 5).join(', ')}${uiFiles.length > 5 ? ', …' : ''}) ` +
      `but the PR description has no ${missing.join(', ')} screenshot. ` +
      (needsFrench ? 'A change to the words needs each size in English and in French. ' : '') +
      'Capture them with .agents/skills/verify-ottawamcp/SKILL.md and embed them as ![Desktop, French](url) or <img alt="Mobile" src="url">. ' +
      'The alt text or the file name has to say desktop, or mobile or phone, and French when it is.',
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
