import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  formatPlaceLabel,
  type FoundPlace,
  type FoundStop,
  groupSuggestions,
  looksLikeAddress,
  shouldSearchPlaces,
} from '../src/place-search.ts';

const STOP: FoundStop = {
  stop_code: '3009',
  name: 'RIDEAU',
  latitude: 45.4265,
  longitude: -75.692,
  wheelchair_boarding: 'unknown',
  routes: [{ route: '1', mode: 'o-train' }],
};

const PLACE: FoundPlace = {
  name: 'Ottawa City Hall',
  address: '110 Laurier Avenue West, Centretown, Ottawa',
  latitude: 45.4208,
  longitude: -75.69027,
};

describe('place-search helpers', () => {
  test('shouldSearchPlaces requires 3+ chars and skips 4-digit stop codes', () => {
    assert.equal(shouldSearchPlaces(''), false);
    assert.equal(shouldSearchPlaces('11'), false);
    assert.equal(shouldSearchPlaces('3009'), false);
    assert.equal(shouldSearchPlaces(' 3009 '), false);
    assert.equal(shouldSearchPlaces('110'), true);
    assert.equal(shouldSearchPlaces('110 Laurier'), true);
    assert.equal(shouldSearchPlaces('Rideau'), true);
  });

  test('looksLikeAddress detects street numbers and Canadian postal codes', () => {
    assert.equal(looksLikeAddress('110 Laurier'), true);
    assert.equal(looksLikeAddress('24B Sussex'), true);
    assert.equal(looksLikeAddress('K1P 1J1'), true);
    assert.equal(looksLikeAddress('k1p1j1'), true);
    assert.equal(looksLikeAddress('Rideau'), false);
    assert.equal(looksLikeAddress('Carleton University'), false);
  });

  test('formatPlaceLabel combines landmark name with distinct street address and keeps street names clean', () => {
    assert.equal(formatPlaceLabel(PLACE), 'Ottawa City Hall, 110 Laurier Avenue West');
    assert.equal(formatPlaceLabel({ name: '3777 Strandherd Drive', address: 'Nepean, Ottawa' }), '3777 Strandherd Drive');
    assert.equal(formatPlaceLabel({ name: 'Byward Market', address: 'ByWard Market Square, Lowertown, Ottawa' }), 'Byward Market');
    assert.equal(formatPlaceLabel({ name: 'Parliament Hill', address: null }), 'Parliament Hill');
  });

  test('groupSuggestions puts addresses first for address queries and stops first otherwise', () => {
    const addressOrder = groupSuggestions('110 Laurier', [STOP], [PLACE]);
    assert.deepEqual(
      addressOrder.groups.map((g) => g.kind),
      ['places', 'stops'],
    );
    assert.equal(addressOrder.items[0]?.kind, 'place');

    const nameOrder = groupSuggestions('Rideau', [STOP], [PLACE]);
    assert.deepEqual(
      nameOrder.groups.map((g) => g.kind),
      ['stops', 'places'],
    );
    assert.equal(nameOrder.items[0]?.kind, 'stop');

    const stopsOnly = groupSuggestions('110 Laurier', [STOP], []);
    assert.deepEqual(
      stopsOnly.groups.map((g) => g.kind),
      ['stops'],
    );
  });
});
