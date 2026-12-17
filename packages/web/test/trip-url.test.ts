import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chosenPoint, devicePoint, readTrip, type Trip, writeTrip } from '../src/trip-url.ts';

const read = (query: string) => readTrip(new URLSearchParams(query));

test('a trip survives the URL', () => {
  const trips: Trip[] = [
    { from: null, to: null, when: { kind: 'now' }, option: null },
    { from: { kind: 'stop', code: '3011' }, to: { kind: 'stop', code: '0777' }, when: { kind: 'now' }, option: '08:12-08:40-1' },
    { from: chosenPoint(45.4215296, -75.6971931), to: null, when: { kind: 'depart_at', at: '2026-12-18T08:00' }, option: null },
    { from: null, to: { kind: 'stop', code: '3009' }, when: { kind: 'arrive_by', at: '2026-12-18T17:30' }, option: 'walk' },
  ];
  for (const trip of trips) assert.deepEqual(read(writeTrip(trip)), trip);
  assert.equal(writeTrip(trips[0]!), '');
});

test("the device's own location is rounded to about 100 m before it can reach the URL", () => {
  assert.equal(writeTrip({ from: devicePoint(45.4215296, -75.6971931), to: null, when: { kind: 'now' }, option: null }), '?from=45.422,-75.697');
});

test('unreadable parts are ignored', () => {
  assert.deepEqual(read('from=rideau&to=95.1,-75.2&depart=2026-13-40T08:00'), { from: null, to: null, when: { kind: 'now' }, option: null });
});
