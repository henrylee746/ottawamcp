import assert from 'node:assert/strict';
import test from 'node:test';
import { liveBusesInput } from '@ottawamcp/server';
import { filterOtherBuses, isStoBus, tripsInView } from '../src/bus-layers.ts';

const oc = { trip_id: '20261219:16473120' };
const sto = { trip_id: '20261219:sto:63064298' };
const stoZero = { trip_id: '0:sto:63064299' };

test('identifies STO trip IDs', () => {
  assert.equal(isStoBus(oc.trip_id), false);
  assert.equal(isStoBus(sto.trip_id), true);
  assert.equal(isStoBus(stoZero.trip_id), true);
});

test('filters city buses independently by OC Transpo and STO checkboxes', () => {
  assert.deepEqual(filterOtherBuses([oc, sto], [], { ocBuses: false, stoBuses: false }), []);
  assert.deepEqual(filterOtherBuses([oc, sto], [], { ocBuses: true, stoBuses: false }), [oc]);
  assert.deepEqual(filterOtherBuses([oc, sto], [], { ocBuses: false, stoBuses: true }), [sto]);
  assert.deepEqual(filterOtherBuses([oc, sto], [], { ocBuses: true, stoBuses: true }), [oc, sto]);
});

test('excludes own buses regardless of agency checkbox state', () => {
  assert.deepEqual(filterOtherBuses([oc, sto], [sto], { ocBuses: true, stoBuses: true }), [oc]);
  assert.deepEqual(filterOtherBuses([oc, sto], [oc], { ocBuses: true, stoBuses: true }), [sto]);
});

const VIEW = { west: -75.7, south: 45.4, east: -75.6, north: 45.45 };
const BOTH = { ocBuses: true, stoBuses: true };
const at = (trip_id: string, longitude: number, latitude: number) => ({ trip_id, longitude, latitude });

test('asks for the trips of checked agencies in and just around the view, once each and in a steady order', () => {
  const buses = [
    at('1:b', -75.65, 45.42),
    at('1:sto:a', -75.65, 45.42),
    at('1:a', -75.69, 45.41),
    at('1:b', -75.66, 45.43),
    at('1:just-west', -75.71, 45.42),
    at('1:just-north', -75.65, 45.46),
    at('1:far-west', -75.72, 45.42),
    at('1:far-east', -75.58, 45.42),
    at('1:far-south', -75.65, 45.38),
    at('1:far-north', -75.65, 45.47),
  ];
  assert.deepEqual(tripsInView(buses, VIEW, BOTH), ['1:a', '1:b', '1:just-north', '1:just-west', '1:sto:a']);
  assert.deepEqual(tripsInView(buses.toReversed(), VIEW, BOTH), tripsInView(buses, VIEW, BOTH));
  assert.deepEqual(tripsInView(buses, VIEW, { ocBuses: false, stoBuses: true }), ['1:sto:a']);
  assert.deepEqual(tripsInView(buses, null, BOTH), []);
});

test('asks for as many trips as live_buses takes, and no more', () => {
  const trip_ids = tripsInView(Array.from({ length: 600 }, (_, i) => at(`1:${i}`, -75.65, 45.42)), VIEW, BOTH);
  assert.equal(liveBusesInput.safeParse({ trip_ids }).success, true);
  assert.equal(liveBusesInput.safeParse({ trip_ids: [...trip_ids, '1:more'] }).success, false);
});
