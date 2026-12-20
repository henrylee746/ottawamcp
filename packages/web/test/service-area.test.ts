import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hasPointOutsideServiceArea, isOutsideServiceArea } from '../src/service-area.ts';
import type { Place } from '../src/trip-url.ts';

const point = (latitude: number, longitude: number): Place => ({ kind: 'point', latitude, longitude });

test('isOutsideServiceArea ignores null and stop places', () => {
  assert.equal(isOutsideServiceArea(null), false);
  assert.equal(isOutsideServiceArea({ kind: 'stop', code: '3009' }), false);
});

test('isOutsideServiceArea keeps Ottawa, Gatineau, and surrounding commuter towns inside', () => {
  const inside = [
    ['downtown Ottawa', 45.4215, -75.6972],
    ['Gatineau', 45.4765, -75.7013],
    ['Kanata', 45.3017, -75.9062],
    ['Orléans', 45.4765, -75.5125],
    ['Buckingham', 45.5882, -75.4178],
    ['Manotick', 45.2255, -75.6844],
    ['Rockland', 45.5467, -75.2912],
    ['Carleton Place', 45.1342, -76.1466],
    ['Wakefield', 45.6378, -75.9293],
  ] as const;
  for (const [label, lat, lon] of inside) {
    assert.equal(isOutsideServiceArea(point(lat, lon)), false, label);
  }
});

test('isOutsideServiceArea flags coordinates far outside Ottawa and Gatineau', () => {
  const outside = [
    ['Toronto', 43.6453, -79.3806],
    ['Montreal', 45.5017, -73.5673],
    ['Kingston', 44.2312, -76.486],
    ['Vancouver', 49.2827, -123.1207],
    ['Null Island', 0, 0],
  ] as const;
  for (const [label, lat, lon] of outside) {
    assert.equal(isOutsideServiceArea(point(lat, lon)), true, label);
  }
});

test('hasPointOutsideServiceArea checks both trip ends', () => {
  const ottawa = point(45.4215, -75.6972);
  const toronto = point(43.6453, -79.3806);
  const stop: Place = { kind: 'stop', code: '3009' };
  assert.equal(hasPointOutsideServiceArea(null, null), false);
  assert.equal(hasPointOutsideServiceArea(ottawa, stop), false);
  assert.equal(hasPointOutsideServiceArea(toronto, stop), true);
  assert.equal(hasPointOutsideServiceArea(stop, toronto), true);
  assert.equal(hasPointOutsideServiceArea(toronto, point(45.5017, -73.5673)), true);
});
