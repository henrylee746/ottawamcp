import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseLots, metresBetween, rideIndex } from '../src/drive-then-bike.ts';
import type { ParkAndCycleLot, Season } from '@ottawamcp/server/park-and-cycle';

const start = { latitude: 45.4, longitude: -75.8 };
const end = { latitude: 45.4, longitude: -75.7 };
const lot = (id: number, longitude: number, latitude = 45.4, season: Season = 'year-round'): ParkAndCycleLot => ({
  id,
  name: { en: `Lot ${id}`, fr: `Lot ${id}` },
  latitude,
  longitude,
  capacity: null,
  season,
  paid: null,
});
const chosen = (lots: ParkAndCycleLot[], date = '2027-01-15') => chooseLots(lots, start, end, date)[0]?.id ?? null;

test('takes the lot nearest the start among those that leave a ride worth taking', () => {
  assert.equal(chosen([lot(1, -75.72), lot(2, -75.75), lot(3, -75.705)]), 2);
});

test('passes over lots behind the start, past the destination, far off the way or too far to ride from', () => {
  assert.equal(chosen([lot(1, -75.83), lot(2, -75.66), lot(3, -75.75, 45.46), lot(4, -75.795)]), null);
});

test('passes over a summer lot only while it is closed', () => {
  const lots = [lot(1, -75.76, 45.4, 'summer'), lot(2, -75.73)];
  assert.equal(chosen(lots, '2027-01-15'), 2);
  assert.equal(chosen(lots, '2027-07-15'), 1);
});

test('measures a degree of latitude as about 111 km', () => {
  assert.ok(Math.abs(metresBetween({ latitude: 45, longitude: -75 }, { latitude: 46, longitude: -75 }) - 111_195) < 10);
});

test('keeps up to three lots to try, nearest the start first', () => {
  const lots = [lot(1, -75.715), lot(2, -75.76), lot(3, -75.74), lot(4, -75.73)];
  assert.deepEqual(chooseLots(lots, start, end, '2027-01-15').map(({ id }) => id), [2, 3, 4]);
});

test('takes a bike-only option only when its streets are not too long', () => {
  const ride = (bike_metres: number) => ({ legs: [{ kind: 'bike' }], bike_metres });
  assert.equal(rideIndex([{ legs: [{ kind: 'walk' }, { kind: 'ride' }] }, ride(7900)]), 1);
  assert.equal(rideIndex([ride(8100)]), -1);
});
