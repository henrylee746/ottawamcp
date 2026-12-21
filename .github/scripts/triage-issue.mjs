#!/usr/bin/env node
// Deterministic, zero-LLM pre-triage helper for newly opened bug / user-report issues.
// Reads issue metadata from GITHUB_EVENT_PATH (never interpolates untrusted text into shell)
// and posts one structured intake comment while leaving agent execution gated on `agent-fix`.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'when', 'what', 'bug',
  'issue', 'error', 'wrong', 'not', 'are', 'was', 'has', 'have', 'into', 'your',
  'page', 'site', 'app', 'report', 'general', 'route', 'transfer', 'times', 'live',
  'status', 'map', 'display', 'search', 'layout', 'something', 'else', 'looks',
  'dans', 'pour', 'avec', 'plus', 'pas', 'sur', 'une', 'des', 'les', 'que', 'qui',
]);

export function extractSignals({ title = '', body = '' }) {
  const combined = `${title}\n${body}`;
  // Exclude noisy metadata rows (browser versions, screen sizes, timestamps) when scanning for 4-digit stop codes.
  const withoutNoiseRows = combined
    .split(/\r?\n/)
    .filter((line) => !/^\|\s*(?:User-Agent|Viewport|Submitted)\s*\|/i.test(line))
    .join('\n');
  const stopCodes = [...new Set([...withoutNoiseRows.matchAll(/\b([1-9]\d{3})\b/g)].map((m) => m[1]))]
    .filter((code) => !code.startsWith('202'))
    .slice(0, 6);
  const pageMatch = combined.match(/\|\s*Page\s*\|\s*`+\s*([^`\n]+?)\s*`+\s*\|/i);
  const categoryMatch = combined.match(/\|\s*Category\s*\|\s*`([a-z-]+)`/i);
  const languageMatch = combined.match(/\|\s*Language\s*\|\s*`(en|fr)`/i);
  return {
    stopCodes,
    page: pageMatch ? pageMatch[1].trim() : null,
    category: categoryMatch ? categoryMatch[1].trim() : null,
    language: languageMatch ? languageMatch[1].trim() : null,
  };
}

export function keywordsFrom(text = '') {
  return new Set(
    text
      .toLowerCase()
      .replace(/^\[bug\]\s*/i, '')
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((word) => word.length >= 4 && !STOP_WORDS.has(word)),
  );
}

export function findPossibleDuplicates(issue, openIssues) {
  const target = keywordsFrom(issue.title);
  if (target.size === 0) return [];
  const scored = [];
  for (const candidate of openIssues) {
    if (candidate.number === issue.number || candidate.pull_request) continue;
    const other = keywordsFrom(candidate.title);
    let overlap = 0;
    for (const word of target) {
      if (other.has(word)) overlap += 1;
    }
    const minNeeded = Math.min(2, target.size);
    if (overlap >= minNeeded) {
      scored.push({ number: candidate.number, title: candidate.title, overlap });
    }
  }
  return scored.sort((a, b) => b.overlap - a.overlap || b.number - a.number).slice(0, 3);
}

export function buildIntakeComment({ issue, signals, duplicates, isUserReport }) {
  const lines = [
    '<!-- issue-triage-intake -->',
    isUserReport
      ? 'Thanks for the report — it was received from the web bug report form and queued for triage.'
      : 'This bug report has been queued for triage.',
    '',
    '### Triage notes',
  ];

  if (signals.category) lines.push(`- **Category:** \`${signals.category}\``);
  if (signals.language) lines.push(`- **Language:** \`${signals.language}\``);
  if (signals.page) lines.push(`- **Page:** \`${signals.page.replaceAll('`', '')}\``);
  if (signals.stopCodes.length > 0) {
    lines.push(`- **Mentioned stop codes:** ${signals.stopCodes.map((c) => `\`${c}\``).join(', ')}`);
  }
  if (duplicates.length > 0) {
    lines.push(
      `- **Possible related issues:** ${duplicates
        .map((d) => `#${d.number}`)
        .join(', ')}`,
    );
  }
  if (lines.at(-1) === '### Triage notes') {
    lines.push('- No structured stop codes or page path detected automatically.');
  }

  lines.push(
    '',
    '---',
    '_No automated agent has run on this issue yet. A maintainer can add the `agent-fix` label to approve an automated fix attempt._',
  );
  return lines.join('\n');
}

export function shouldTriageIssue(issue) {
  if (!issue || issue.pull_request) return false;
  const labels = new Set((issue.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name)));
  return labels.has('user-report') || labels.has('bug');
}

async function ghFetch(url, token, init = {}) {
  const response = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'ottawamcp-issue-triage',
      ...(init.headers ?? {}),
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(`GitHub API ${response.status} on ${url}: ${text.slice(0, 200)}`);
  }
  return response.status === 204 ? null : response.json();
}

async function main() {
  const mode = process.argv[2] ?? 'intake';
  const token = process.env.GITHUB_TOKEN;
  const repository = process.env.GITHUB_REPOSITORY;
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (!token || !repository || !eventPath) {
    throw new Error('Missing GITHUB_TOKEN, GITHUB_REPOSITORY, or GITHUB_EVENT_PATH.');
  }

  const event = JSON.parse(readFileSync(eventPath, 'utf8'));
  const issue = event.issue;
  if (!issue || issue.pull_request) {
    console.log('Not an issue event; skipping.');
    return;
  }

  const apiBase = `https://api.github.com/repos/${repository}`;

  if (mode === 'intake') {
    if (!shouldTriageIssue(issue)) {
      console.log(`Issue #${issue.number} does not have bug/user-report label; skipping intake.`);
      return;
    }

    const labels = new Set((issue.labels ?? []).map((l) => (typeof l === 'string' ? l : l.name)));
    if (!labels.has('needs-triage')) {
      await ghFetch(`${apiBase}/issues/${issue.number}/labels`, token, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ labels: ['needs-triage'] }),
      });
    }

    const existingComments = await ghFetch(`${apiBase}/issues/${issue.number}/comments?per_page=30`, token);
    if (existingComments.some((c) => typeof c.body === 'string' && c.body.includes('<!-- issue-triage-intake -->'))) {
      console.log(`Issue #${issue.number} already has an intake comment; skipping.`);
      return;
    }

    const openIssues = await ghFetch(`${apiBase}/issues?state=open&per_page=50`, token);
    const signals = extractSignals({ title: issue.title ?? '', body: issue.body ?? '' });
    const duplicates = findPossibleDuplicates(issue, openIssues);
    const body = buildIntakeComment({
      issue,
      signals,
      duplicates,
      isUserReport: labels.has('user-report'),
    });

    await ghFetch(`${apiBase}/issues/${issue.number}/comments`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
    console.log(`Posted intake triage comment on #${issue.number}.`);
    return;
  }

  if (mode === 'agent-gate') {
    const sender = event.sender?.login;
    if (!sender) {
      console.log('Missing sender; refusing agent run.');
      return;
    }
    const owner = repository.split('/')[0];
    let authorized = sender.toLowerCase() === owner.toLowerCase();
    if (!authorized) {
      try {
        const perm = await ghFetch(`${apiBase}/collaborators/${encodeURIComponent(sender)}/permission`, token);
        authorized = new Set(['admin', 'maintain', 'write']).has(perm.permission);
      } catch (err) {
        console.log(`Could not verify collaborator permission for ${sender}: ${err instanceof Error ? err.message : err}`);
        authorized = false;
      }
    }
    if (!authorized) {
      console.log(`Sender ${sender} is not an authorized maintainer; refusing agent-fix run.`);
      return;
    }

    const body = [
      '<!-- agent-fix-gate -->',
      `Approved for automated fix by @${sender} via the \`agent-fix\` label.`,
      '',
      'No agent API key secret is configured yet in this repository (e.g. `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, or `GEMINI_API_KEY`). Once one is added and wired into the `agent-fix` job in `.github/workflows/issue-triage.yml`, applying this label will run the agent automatically.',
    ].join('\n');

    await ghFetch(`${apiBase}/issues/${issue.number}/comments`, token, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    });
    console.log(`Authorized agent-fix gate for #${issue.number} (approved by ${sender}).`);
    return;
  }

  throw new Error(`Unknown mode: ${mode}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}
