import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chosenPoint, devicePoint, namedPoint, optionKey, readTrip, samePlace, type Trip, writeTrip } from '../src/trip-url.ts';

const read = (query: string) => readTrip(new URLSearchParams(query));

test('a trip survives the URL', () => {
  const trips: Trip[] = [
    { from: null, to: null, when: { kind: 'now' }, walk: null, parkAndRide: false, option: null },
    { from: { kind: 'stop', code: '3011' }, to: { kind: 'stop', code: '0777' }, when: { kind: 'now' }, walk: 400, parkAndRide: true, option: 'park7-95.08:12.3011.0777' },
    { from: chosenPoint(45.4215296, -75.6971931), to: null, when: { kind: 'depart_at', at: '2026-12-18T08:00' }, walk: 1200, parkAndRide: false, option: null },
    {
      from: namedPoint(45.4208017, -75.6902694, 'Ottawa City Hall, 110 Laurier Avenue West'),
      to: namedPoint(45.3858581, -75.6950041, 'Carleton University'),
      when: { kind: 'now' },
      walk: null,
      parkAndRide: true,
      option: null,
    },
    { from: null, to: { kind: 'stop', code: '3009' }, when: { kind: 'arrive_by', at: '2026-12-18T17:30' }, walk: null, parkAndRide: false, option: 'walk' },
  ];
  for (const trip of trips) assert.deepEqual(read(writeTrip(trip)), trip);
  assert.equal(writeTrip(trips[0]!), '');
});

test('named points ignore orphan names, cap labels at 120 chars, and compare coordinates only', () => {
  assert.deepEqual(read('from=3011&from_name=Ignored+Stop+Name&to_name=No+Point'), {
    from: { kind: 'stop', code: '3011' },
    to: null,
    when: { kind: 'now' },
    walk: null,
    parkAndRide: false,
    option: null,
  });

  const long = namedPoint(45.4208, -75.69027, 'A'.repeat(150));
  assert.equal(long.kind === 'point' ? long.label?.length : 0, 120);

  const a = namedPoint(45.4208, -75.69027, 'Ottawa City Hall');
  const b = chosenPoint(45.4208, -75.69027);
  assert.equal(samePlace(a, b), true);
});

test("the device's own location is rounded to about 100 m before it can reach the URL", () => {
  assert.equal(writeTrip({ from: devicePoint(45.4215296, -75.6971931), to: null, when: { kind: 'now' }, walk: null, parkAndRide: false, option: null }), '?from=45.422,-75.697');
});

test('unreadable parts are ignored', () => {
  assert.deepEqual(read('from=rideau&to=95.1,-75.2&depart=2026-13-40T08:00&walk=500&park=yes'), {
    from: null,
    to: null,
    when: { kind: 'now' },
    walk: null,
    parkAndRide: false,
    option: null,
  });
});

test('a Park & Ride option and a plain one on the same bus have different keys', () => {
  const stop = { stop_code: '3011', name: "TUNNEY'S PASTURE" };
  const legs = [{ kind: 'walk' as const }, { kind: 'ride' as const, route: '1', scheduled_depart: '2026-12-18T08:12:00-05:00', from: stop, to: { stop_code: '3009', name: 'RIDEAU' } }];
  assert.equal(optionKey({ park_and_ride: null, legs }), '1.08:12.3011.3009');
  assert.equal(optionKey({ park_and_ride: { lot_id: 7 }, legs }), 'park7-1.08:12.3011.3009');
});
