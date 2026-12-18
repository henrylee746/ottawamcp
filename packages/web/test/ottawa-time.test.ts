import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { atOffsetOf, clock } from '../src/ottawa-time.ts';

const label = (request: string, instant: string) => clock(atOffsetOf(request, Date.parse(instant)), 'en');

describe('Ottawa local time on the shared axis', () => {
  test('keeps 01:30 EST and reads the next hour as 03:00 after the spring-forward', () => {
    const request = '2026-03-08T01:30:00-05:00';
    assert.deepEqual(
      [
        label(request, '2026-03-08T01:30:00-05:00'),
        label(request, '2026-03-08T03:00:00-04:00'),
        label(request, '2026-03-08T03:30:00-04:00'),
      ],
      ['01:30', '03:00', '03:30'],
    );
  });

  test('leaves a winter evening on the clock the ride shows', () => {
    const evening = '2026-01-15T19:00:00-05:00';
    assert.equal(label(evening, evening), '19:00');
  });
});
