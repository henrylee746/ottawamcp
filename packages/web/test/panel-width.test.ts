import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clampPanelWidth, maxPanelWidth, PANEL_MIN } from '../src/panel-width.ts';

test('a dragged panel stays usable and leaves half the screen for the map', () => {
  assert.equal(clampPanelWidth(100, 1400), 320);
  assert.equal(clampPanelWidth(900, 1400), 700);
  assert.equal(clampPanelWidth(480, 1600), 480);
});

test('maxPanelWidth is half the container width, never below PANEL_MIN', () => {
  assert.equal(maxPanelWidth(1280), 640);
  assert.equal(maxPanelWidth(1281), 640);
  assert.equal(maxPanelWidth(500), PANEL_MIN);
});
