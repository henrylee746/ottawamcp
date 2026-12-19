import assert from 'node:assert/strict';
import test from 'node:test';
import { busBody } from '../src/components/map-overlay.ts';

test('picks the STO bus body for STO trip IDs and the OC Transpo body otherwise', () => {
  assert.equal(busBody('20261219:sto:63064298'), 'sto-bus-body');
  assert.equal(busBody('0:sto:63064298'), 'sto-bus-body');
  assert.equal(busBody('20261219:16473120'), 'bus-body');
  assert.equal(busBody('20261219:108975485-JAN27-JAN27SU-Sunday-02-1'), 'bus-body');
});
