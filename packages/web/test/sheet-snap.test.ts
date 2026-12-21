import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampSheetPercent, nextSnap, snapAfterDrag, snapOnUserZoom, stepSnap } from '../src/sheet-snap.ts';

test('tapping cycles split -> map -> details -> split', () => {
  assert.equal(nextSnap('split'), 'map');
  assert.equal(nextSnap('map'), 'details');
  assert.equal(nextSnap('details'), 'split');
});

test('stepSnap clamps at map and details ends', () => {
  assert.equal(stepSnap('map', -1), 'map');
  assert.equal(stepSnap('map', 1), 'split');
  assert.equal(stepSnap('details', 1), 'details');
  assert.equal(stepSnap('details', -1), 'split');
});

test('snapAfterDrag snaps to nearest point or advances on a flick', () => {
  assert.equal(snapAfterDrag('split', 24, -10), 'map');
  assert.equal(snapAfterDrag('split', 52, 8), 'split');
  assert.equal(snapAfterDrag('split', 78, 10), 'details');
  // Small upward flick past 40px advances split -> details even if still closer to split.
  assert.equal(snapAfterDrag('split', 56, 55), 'details');
  // Small downward flick past 40px drops split -> map even if still closer to split.
  assert.equal(snapAfterDrag('split', 44, -55), 'map');
});

test('clampSheetPercent stays inside allowed bounds', () => {
  assert.equal(clampSheetPercent(5), 18);
  assert.equal(clampSheetPercent(50), 50);
  assert.equal(clampSheetPercent(99), 92);
});

test('snapOnUserZoom drops split to map without touching map or details', () => {
  assert.equal(snapOnUserZoom('split'), 'map');
  assert.equal(snapOnUserZoom('map'), 'map');
  assert.equal(snapOnUserZoom('details'), 'details');
});
