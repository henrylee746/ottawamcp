import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_LAYERS, parseLayers } from '../src/map-layers.ts';

test('stored layers come back, and anything unreadable falls back to the default', () => {
  const chosen = { events: false, lots: true, parkAndCycle: true, ocBuses: false, stoBuses: true };
  assert.deepEqual(parseLayers(JSON.stringify(chosen)), chosen);
  assert.deepEqual(parseLayers('{"lots":true,"events":"no"}'), { ...DEFAULT_LAYERS, lots: true });
  for (const text of [null, '', 'nonsense', 'null', '7']) assert.deepEqual(parseLayers(text), DEFAULT_LAYERS);
});
