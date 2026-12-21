import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { secondsSince } from '../src/use-now.ts';

describe('secondsSince', () => {
  const seen = '2026-12-21T08:15:00-05:00';
  const seenMs = Date.parse(seen);

  test('counts seconds from an ISO time with an offset', () => {
    assert.equal(secondsSince(seen, seenMs + 45_000), 45);
    assert.equal(secondsSince(seen, seenMs + 90_500), 90.5);
  });

  test('never goes below zero when the clocks disagree', () => {
    assert.equal(secondsSince(seen, seenMs - 5_000), 0);
  });
});
