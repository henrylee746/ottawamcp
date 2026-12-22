import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_LAYERS, parseLayers, readLayers, readSmoothBuses, writeLayers, writeSmoothBuses } from '../src/map-layers.ts';

test('stored layers come back, and anything unreadable falls back to the default', () => {
  const chosen = { events: false, lots: true, parkAndCycle: true, ocBuses: false, stoBuses: true };
  assert.deepEqual(parseLayers(JSON.stringify(chosen)), chosen);
  assert.deepEqual(parseLayers('{"lots":true,"events":"no"}'), { ...DEFAULT_LAYERS, lots: true });
  for (const text of [null, '', 'nonsense', 'null', '7']) assert.deepEqual(parseLayers(text), DEFAULT_LAYERS);
});

test('with storage blocked, a choice still lasts as long as the page', () => {
  const chosen = { ...DEFAULT_LAYERS, lots: true };
  writeLayers(chosen);
  assert.deepEqual(readLayers(), chosen);
});

test('smooth bus movement is off until chosen, and a choice lasts with storage blocked', () => {
  assert.equal(readSmoothBuses(), false);
  writeSmoothBuses(true);
  assert.equal(readSmoothBuses(), true);
  writeSmoothBuses(false);
  assert.equal(readSmoothBuses(), false);
});
