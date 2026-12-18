import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { clock, inOttawa } from '../src/ottawa-time.ts';

const label = (instant: string) => clock(inOttawa(Date.parse(instant)), 'en');

describe('Ottawa local time on the shared axis', () => {
  test('keeps 01:30 EST and reads the next hour as 03:00 after the spring-forward', () => {
    assert.deepEqual(
      [label('2026-03-08T01:30:00-05:00'), label('2026-03-08T03:00:00-04:00'), label('2026-03-08T03:30:00-04:00')],
      ['01:30', '03:00', '03:30'],
    );
  });

  test('leaves a winter evening on the clock the ride shows', () => {
    assert.equal(label('2026-01-15T19:00:00-05:00'), '19:00');
  });
});
