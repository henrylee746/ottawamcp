import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildIntakeComment,
  extractSignals,
  findPossibleDuplicates,
  shouldTriageIssue,
} from './triage-issue.mjs';

test('shouldTriageIssue only matches bug and user-report issues, not PRs or unrelated issues', () => {
  assert.equal(shouldTriageIssue({ labels: [{ name: 'user-report' }] }), true);
  assert.equal(shouldTriageIssue({ labels: [{ name: 'bug' }] }), true);
  assert.equal(shouldTriageIssue({ labels: [{ name: 'enhancement' }] }), false);
  assert.equal(shouldTriageIssue({ labels: [] }), false);
  assert.equal(shouldTriageIssue({ labels: [{ name: 'bug' }], pull_request: {} }), false);
});

test('extractSignals extracts category, language, page path, and 4-digit stop codes while skipping years', () => {
  const signals = extractSignals({
    title: '[Bug] Wrong route or transfer: Stop 3011 to 3009 looks wrong',
    body: [
      '| Category | `wrong-route` (Wrong route or transfer) |',
      '| Language | `fr` |',
      '| Submitted | `2026-12-20T12:00:00Z` |',
      '| Page | ``` /fr?from=3011&to=3009 ``` |',
      'Checked again around 2027 timetable.',
    ].join('\n'),
  });
  assert.equal(signals.category, 'wrong-route');
  assert.equal(signals.language, 'fr');
  assert.equal(signals.page, '/fr?from=3011&to=3009');
  assert.deepEqual(signals.stopCodes, ['3011', '3009']);
});

test('extractSignals ignores User-Agent, Viewport, and Submitted metadata rows for stop codes', () => {
  const signals = extractSignals({
    title: '[Bug] General bug: Smoke test',
    body: [
      '| Category | `other` (General bug) |',
      '| Language | `en` |',
      '| Submitted | `2026-12-21T02:16:39.051Z` |',
      '| Page | ``` /en/report ``` |',
      '| Viewport | `1280x900` |',
      '| User-Agent | ``` Mozilla/5.0 WindowsPowerShell/5.1.22621.2506 ``` |',
    ].join('\n'),
  });
  assert.deepEqual(signals.stopCodes, []);
  assert.equal(signals.page, '/en/report');
});

test('findPossibleDuplicates ranks overlapping open issues and ignores self and PRs', () => {
  const issue = { number: 50, title: '[Bug] Route or transfer: Hurdman detour missing westbound stop' };
  const open = [
    issue,
    { number: 49, title: 'Hurdman detour missing stop', pull_request: {} },
    { number: 48, title: 'Missing Hurdman westbound platform on detour' },
    { number: 47, title: 'Dark mode contrast tweak' },
  ];
  const matches = findPossibleDuplicates(issue, open);
  assert.deepEqual(
    matches.map((m) => m.number),
    [48],
  );
});

test('buildIntakeComment includes marker, signals, duplicates, and agent-fix gate note', () => {
  const comment = buildIntakeComment({
    issue: { number: 50 },
    signals: { category: 'wrong-route', language: 'en', page: '/en?from=3011', stopCodes: ['3011'] },
    duplicates: [{ number: 12, title: 'Old report' }],
    isUserReport: true,
  });
  assert.ok(comment.includes('<!-- issue-triage-intake -->'));
  assert.ok(comment.includes('`wrong-route`'));
  assert.ok(comment.includes('`/en?from=3011`'));
  assert.ok(comment.includes('`3011`'));
  assert.ok(comment.includes('#12'));
  assert.ok(comment.includes('`agent-fix`'));
});
