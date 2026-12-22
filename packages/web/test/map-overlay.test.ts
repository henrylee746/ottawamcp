import assert from 'node:assert/strict';
import test from 'node:test';
import { busBody, nearestHit, showFarBuses } from '../src/components/map-overlay.ts';

test('picks the STO bus body for STO trip IDs and the OC Transpo body otherwise', () => {
  assert.equal(busBody('20261219:sto:63064298'), 'sto-bus-body');
  assert.equal(busBody('0:sto:63064298'), 'sto-bus-body');
  assert.equal(busBody('20261219:16473120'), 'bus-body');
  assert.equal(busBody('20261219:108975485-JAN27-JAN27SU-Sunday-02-1'), 'bus-body');
});

test('a click takes the closest symbol, and the one on top when two are as close', () => {
  const at = (name: string, x: number) => ({ name, geometry: { type: 'Point' as const, coordinates: [x, 0] } });
  const take = (...hits: ReturnType<typeof at>[]) => nearestHit(hits, { x: 0, y: 0 }, ([x, y]) => ({ x, y }))?.name;
  assert.equal(take(at('neighbour on top', 11), at('clicked', 1)), 'clicked');
  assert.equal(take(at('top', 3), at('under', -3)), 'top');
  assert.equal(take(), undefined);
});

test('the dot layers are left alone while a new style has not loaded', () => {
  const unloaded = {
    getLayer: () => undefined,
    setLayoutProperty: () => assert.fail('Style is not done loading.'),
    setLayerZoomRange: () => assert.fail('Style is not done loading.'),
  };
  showFarBuses(unloaded as unknown as Parameters<typeof showFarBuses>[0], false);
});
