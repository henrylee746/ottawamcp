import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockHm, readServiceDate, summarizeScheduleTimes } from '../src/schedule-date.ts';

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

test('summarizing an empty timetable returns null bounds and no groups', () => {
  assert.deepEqual(summarizeScheduleTimes([]), {
    first: null,
    last: null,
    count: 0,
    frequencyMinutes: null,
    byHour: [],
  });
});

test('a single departure has no frequency and equal first and last times', () => {
  assert.deepEqual(summarizeScheduleTimes(['09:15']), {
    first: '09:15',
    last: '09:15',
    count: 1,
    frequencyMinutes: null,
    byHour: [{ hour: '09', times: ['09:15'] }],
  });
});

test('uniform headways compute the matching frequency', () => {
  const summary = summarizeScheduleTimes(['08:00', '08:15', '08:30']);
  assert.equal(summary.frequencyMinutes, 15);
  assert.equal(summary.first, '08:00');
  assert.equal(summary.last, '08:30');
  assert.equal(summary.count, 3);
  assert.deepEqual(summary.byHour, [{ hour: '08', times: ['08:00', '08:15', '08:30'] }]);
});

test('after-midnight departures unwrap across midnight in order', () => {
  const summary = summarizeScheduleTimes(['23:30', '23:50', '00:10', '00:30']);
  assert.equal(summary.frequencyMinutes, 20);
  assert.equal(summary.first, '23:30');
  assert.equal(summary.last, '00:30');
  assert.deepEqual(
    summary.byHour.map((group) => group.hour),
    ['23', '00'],
  );
  assert.deepEqual(summary.byHour, [
    { hour: '23', times: ['23:30', '23:50'] },
    { hour: '00', times: ['00:10', '00:30'] },
  ]);
});

test('duplicate timestamps ignore zero-minute gaps', () => {
  assert.equal(summarizeScheduleTimes(['08:00', '08:00', '08:20']).frequencyMinutes, 20);
  assert.equal(summarizeScheduleTimes(['08:00', '08:00']).frequencyMinutes, null);
});

test('commuter routes use the median headway so midday breaks do not distort it', () => {
  const summary = summarizeScheduleTimes(['07:00', '07:30', '08:00', '16:00', '16:30', '17:00']);
  assert.equal(summary.frequencyMinutes, 30);
});

test('sequential grouping keeps an after-midnight 00 hour separate from an early-day 00 hour', () => {
  const summary = summarizeScheduleTimes(['00:05', '06:00', '00:15']);
  assert.deepEqual(summary.byHour, [
    { hour: '00', times: ['00:05'] },
    { hour: '06', times: ['06:00'] },
    { hour: '00', times: ['00:15'] },
  ]);
});
