import assert from 'node:assert/strict';
import test from 'node:test';
import { filterOtherBuses, isStoBus } from '../src/bus-layers.ts';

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
