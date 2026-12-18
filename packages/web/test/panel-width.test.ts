import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampPanelWidth } from '../src/panel-width.ts';

test('a dragged panel stays usable and leaves half the screen for the map', () => {
  assert.equal(clampPanelWidth(100, 1400), 320);
  assert.equal(clampPanelWidth(900, 1400), 700);
  assert.equal(clampPanelWidth(480, 1600), 480);
});
