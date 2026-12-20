import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockHm, readServiceDate } from '../src/schedule-date.ts';

test('a service date is kept only as YYYY-MM-DD', () => {
  assert.equal(readServiceDate('2026-12-20'), '2026-12-20');
  assert.equal(readServiceDate(['2026-12-20', 'ignored']), '2026-12-20');
  assert.equal(readServiceDate('20-12-2026'), null);
  assert.equal(readServiceDate(undefined), null);
});

test('a timetable clock is shown in the page language', () => {
  assert.equal(clockHm('08:05', 'en'), '08:05');
  assert.equal(clockHm('08:05', 'fr'), '8\u00a0h\u00a005');
});
