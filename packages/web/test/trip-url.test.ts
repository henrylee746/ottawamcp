import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignLanguage, chosenPoint, devicePoint, namedPoint, optionKey, pointLabel, readTrip, samePlace, type Trip, writeTrip } from '../src/trip-url.ts';

const read = (query: string) => readTrip(new URLSearchParams(query));

test('a trip survives the URL', () => {
  const trips: Trip[] = [
    { from: null, to: null, when: { kind: 'now' }, mode: null, exclude: [], parkAndRide: false, driveThenBike: false, bike: false, option: null },
    { from: { kind: 'stop', code: '3011' }, to: { kind: 'stop', code: '0777' }, when: { kind: 'now' }, mode: 'o-train', exclude: ['school'], parkAndRide: true, driveThenBike: true, bike: false, option: 'park7-95.08:12.3011.0777' },
    { from: chosenPoint(45.4215296, -75.6971931), to: null, when: { kind: 'depart_at', at: '2026-12-18T08:00' }, mode: 'bus', exclude: ['sto', 'special_event'], parkAndRide: false, driveThenBike: false, bike: true, option: null },
    {
      from: namedPoint(45.4208017, -75.6902694, 'Ottawa City Hall, 110 Laurier Avenue West'),
      to: namedPoint(45.3858581, -75.6950041, 'Carleton University'),
      when: { kind: 'now' },
      mode: null,
      exclude: [],
      parkAndRide: true,
      driveThenBike: true,
      bike: true,
      option: null,
    },
    { from: null, to: { kind: 'stop', code: '3009' }, when: { kind: 'arrive_by', at: '2026-12-18T17:30' }, mode: null, exclude: [], parkAndRide: false, driveThenBike: false, bike: false, option: 'walk' },
    { from: null, to: { kind: 'stop', code: '3009' }, when: { kind: 'now' }, mode: null, exclude: [], parkAndRide: false, driveThenBike: false, bike: true, option: 'bike' },
  ];
  for (const trip of trips) assert.deepEqual(read(writeTrip(trip)), trip);
  assert.equal(writeTrip(trips[0]!), '');
});

test('named points ignore orphan names, cap labels at 120 chars, and compare coordinates only', () => {
  assert.deepEqual(read('from=3011&from_name=Ignored+Stop+Name&to_name=No+Point'), {
    from: { kind: 'stop', code: '3011' },
    to: null,
    when: { kind: 'now' },
    mode: null,
    exclude: [],
    parkAndRide: false,
    driveThenBike: false,
    bike: false,
    option: null,
  });

  const long = namedPoint(45.4208, -75.69027, 'A'.repeat(150));
  assert.equal(long.kind === 'point' ? long.label?.length : 0, 120);

  const a = namedPoint(45.4208, -75.69027, 'Ottawa City Hall');
  const b = chosenPoint(45.4208, -75.69027);
  assert.equal(samePlace(a, b), true);
});

test('a place name follows the page language and the trip keeps its coordinates', () => {
  const at = (from: Trip['from']): Trip => ({ from, to: null, when: { kind: 'now' }, mode: null, exclude: [], parkAndRide: false, driveThenBike: false, bike: false, option: null });
  const both = namedPoint(45.4237, -75.7009, { en: 'Parliament Hill', fr: 'Colline du Parlement' });
  assert.equal(pointLabel(both, 'fr'), 'Colline du Parlement');
  assert.equal(pointLabel(both, 'en'), 'Parliament Hill');

  const storedQuery = writeTrip(at(both));
  const stored = read(storedQuery).from;
  assert.equal(stored?.kind, 'point');
  assert.equal(stored?.kind === 'point' ? stored.latitude : undefined, 45.4237);
  assert.equal(stored?.kind === 'point' ? stored.longitude : undefined, -75.7009);
  assert.match(storedQuery, /from=45\.4237,-75\.7009/);
  assert.equal(stored && pointLabel(stored, 'fr'), 'Colline du Parlement');
  assert.equal(stored && pointLabel(stored, 'en'), 'Parliament Hill');

  const english = namedPoint(45.4237, -75.7009, { en: 'Parliament Hill' });
  assert.equal(pointLabel(english, 'en'), 'Parliament Hill');
  assert.equal(pointLabel(english, 'fr'), undefined);
  const linkedQuery = writeTrip(assignLanguage(at(english), 'en'));
  const linked = read(linkedQuery).from;
  assert.match(linkedQuery, /from=45\.4237,-75\.7009/);
  assert.equal(linked?.kind === 'point' ? linked.latitude : undefined, 45.4237);
  assert.equal(linked?.kind === 'point' ? linked.longitude : undefined, -75.7009);
  assert.equal(linked && pointLabel(linked, 'fr'), undefined);
  assert.equal(linked && pointLabel(linked, 'en'), 'Parliament Hill');

  const legacyQuery = writeTrip(assignLanguage(at(namedPoint(45.4237, -75.7009, 'Parliament Hill')), 'en'));
  const legacy = read(legacyQuery).from;
  assert.match(legacyQuery, /from=45\.4237,-75\.7009/);
  assert.equal(legacy?.kind === 'point' ? legacy.latitude : undefined, 45.4237);
  assert.equal(legacy && pointLabel(legacy, 'fr'), undefined);
  assert.equal(legacy && pointLabel(legacy, 'en'), 'Parliament Hill');
});

test("the device's own location is rounded to about 100 m before it can reach the URL", () => {
  assert.equal(writeTrip({ from: devicePoint(45.4215296, -75.6971931), to: null, when: { kind: 'now' }, mode: null, exclude: [], parkAndRide: false, driveThenBike: false, bike: false, option: null }), '?from=45.422,-75.697');
});

test('unreadable parts are ignored', () => {
  assert.deepEqual(read('from=rideau&to=95.1,-75.2&depart=2026-13-40T08:00&walk=400&mode=ferry&exclude=ferry,school&park=yes'), {
    from: null,
    to: null,
    when: { kind: 'now' },
    mode: null,
    exclude: ['school'],
    parkAndRide: false,
    driveThenBike: false,
    bike: false,
    option: null,
  });
  assert.match(writeTrip({ from: { kind: 'stop', code: '3011' }, to: { kind: 'stop', code: '3009' }, when: { kind: 'now' }, mode: null, exclude: ['special_event', 'sto'], parkAndRide: false, driveThenBike: false, bike: false, option: null }), /exclude=sto,special_event/);
  for (const impossible of ['2026-02-30T08:00', '2026-02-31T12:00']) {
    assert.deepEqual(read(`depart=${impossible}`).when, { kind: 'now' });
  }
});

test('a Park & Ride option and a plain one on the same bus have different keys', () => {
  const stop = { stop_code: '3011', name: "TUNNEY'S PASTURE" };
  const legs = [{ kind: 'walk' as const }, { kind: 'ride' as const, route: '1', scheduled_depart: '2026-12-18T08:12:00-05:00', from: stop, to: { stop_code: '3009', name: 'RIDEAU' } }];
  assert.equal(optionKey({ park_and_ride: null, legs }), '1.08:12.3011.3009');
  assert.equal(optionKey({ park_and_ride: { lot_id: 7 }, legs }), 'park7-1.08:12.3011.3009');
  assert.equal(optionKey({ park_and_ride: null, legs: [{ kind: 'bike' }] }), 'bike');
  assert.equal(optionKey({ park_and_ride: null, legs: [{ kind: 'walk' }] }), 'walk');
});
