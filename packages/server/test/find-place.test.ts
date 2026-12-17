import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync } from 'node:fs';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { ToolError } from '../src/errors.ts';
import { createPhotonPlaceSearch } from '../src/places/geocoder.ts';
import { createServerFactory } from '../src/server.ts';
import { findPlace, findPlaceInput, findPlaceOutput, findPlaceText } from '../src/tools/find-place.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';

function feature(properties: Record<string, unknown>, coordinates: [number, number] = [-75.6902694, 45.4208017]) {
  return {
    type: 'Feature',
    geometry: { type: 'Point', coordinates },
    properties,
  };
}

describe('find_place', () => {
  test('formats street addresses, landmarks, Gatineau Quebec, and postal codes cleanly', async () => {
    const places = createPhotonPlaceSearch(async () => ({
      features: [
        feature(
          {
            housenumber: '3777',
            street: 'Strandherd Drive',
            district: 'Nepean',
            city: 'Ottawa',
            state: 'Ontario',
            osm_key: 'place',
            osm_value: 'house',
          },
          [-75.7472514, 45.2680283],
        ),
        feature(
          {
            name: 'Ottawa City Hall',
            housenumber: '110',
            street: 'Laurier Avenue West',
            district: 'Centretown',
            city: 'Ottawa',
            state: 'Ontario',
            osm_key: 'amenity',
            osm_value: 'townhall',
          },
          [-75.6902694, 45.4208017],
        ),
        feature(
          {
            name: 'Place du Portage',
            housenumber: '11',
            street: 'Rue Laurier',
            district: 'Hull',
            city: 'Gatineau',
            state: 'Quebec',
            osm_key: 'building',
            osm_value: 'office',
          },
          [-75.7161234, 45.4271234],
        ),
        feature(
          {
            name: 'K1P 1J1',
            district: 'Somerset',
            city: 'Ottawa',
            state: 'Ontario',
            postcode: 'K1P 1J1',
            osm_key: 'place',
            osm_value: 'postcode',
          },
          [-75.6900301, 45.4210989],
        ),
      ],
    }));

    const result = findPlaceOutput.parse(await findPlace({ places }, findPlaceInput.parse({ query: 'laurier', limit: 5 })));
    assert.deepEqual(result.places, [
      { name: '3777 Strandherd Drive', address: 'Nepean, Ottawa', latitude: 45.26803, longitude: -75.74725 },
      { name: 'Ottawa City Hall', address: '110 Laurier Avenue West, Centretown, Ottawa', latitude: 45.4208, longitude: -75.69027 },
      { name: 'Place du Portage', address: '11 Rue Laurier, Hull, Gatineau, Quebec', latitude: 45.42712, longitude: -75.71612 },
      { name: 'K1P 1J1', address: 'Somerset, Ottawa', latitude: 45.4211, longitude: -75.69003 },
    ]);
    assert.match(findPlaceText(result), /Ottawa City Hall, 110 Laurier Avenue West, Centretown, Ottawa \(45\.4208, -75\.69027\)/);
  });

  test('filters transit stops, footways, out-of-bbox coordinates, duplicates, and malformed features', async () => {
    const places = createPhotonPlaceSearch(async () => ({
      features: [
        feature({ name: 'Rideau Stop', osm_key: 'highway', osm_value: 'bus_stop', city: 'Ottawa' }),
        feature({ name: 'Hurdman Platform', osm_key: 'public_transport', osm_value: 'stop_position', city: 'Ottawa' }),
        feature({ name: 'Rideau Centre Level 3', osm_key: 'highway', osm_value: 'footway', city: 'Ottawa' }),
        feature({ name: 'Toronto City Hall', city: 'Toronto', state: 'Ontario' }, [-79.3832, 43.6534]),
        { bad: 'feature' },
        feature(
          {
            name: 'Ottawa City Hall',
            housenumber: '110',
            street: 'Laurier Avenue West',
            district: 'Centretown',
            city: 'Ottawa',
            osm_key: 'amenity',
            osm_value: 'townhall',
          },
          [-75.69027, 45.4208],
        ),
        feature(
          {
            name: 'Ottawa City Hall',
            housenumber: '110',
            street: 'Laurier Avenue West',
            district: 'Centretown',
            city: 'Ottawa',
            osm_key: 'office',
            osm_value: 'government',
          },
          [-75.69027, 45.4208],
        ),
      ],
    }));

    const result = await findPlace({ places }, findPlaceInput.parse({ query: 'city hall', limit: 5 }));
    assert.equal(result.places.length, 1);
    assert.equal(result.places[0]?.name, 'Ottawa City Hall');
  });

  test('sends French lang parameter, caches successful searches, and does not cache failures', async () => {
    let clock = 0;
    const requested: string[] = [];
    let fail = true;
    const places = createPhotonPlaceSearch(
      async (url) => {
        requested.push(url);
        if (fail) throw new Error('ECONNRESET');
        return { features: [feature({ name: 'Colline du Parlement', street: 'chemin Parliament', city: 'Ottawa' })] };
      },
      () => clock,
    );

    await assert.rejects(
      findPlace({ places }, findPlaceInput.parse({ query: 'Colline du Parlement', language: 'fr' })),
      (error) => error instanceof ToolError && error.code === 'UPSTREAM_UNAVAILABLE',
    );
    fail = false;

    const first = await findPlace({ places }, findPlaceInput.parse({ query: 'Colline du Parlement', language: 'fr' }));
    const second = await findPlace({ places }, findPlaceInput.parse({ query: 'colline du parlement', language: 'fr' }));
    assert.equal(first.places[0]?.name, 'Colline du Parlement');
    assert.deepEqual(second, first);
    assert.equal(requested.length, 2);
    const params = new URL(requested[1]!).searchParams;
    assert.equal(params.get('lang'), 'fr');
    assert.equal(params.get('bbox'), '-76.36,44.96,-75.24,45.54');

    clock += 6 * 60_000;
    await findPlace({ places }, findPlaceInput.parse({ query: 'Colline du Parlement', language: 'fr' }));
    assert.equal(requested.length, 3);
  });

  test('returns UPSTREAM_UNAVAILABLE when the geocoder returns an invalid top-level payload', async () => {
    const places = createPhotonPlaceSearch(async () => ({ unexpected: true }));
    await assert.rejects(
      findPlace({ places }, findPlaceInput.parse({ query: '110 Laurier' })),
      (error) => error instanceof ToolError && error.code === 'UPSTREAM_UNAVAILABLE',
    );
  });

  test('createServerFactory answers find_place even when no GTFS database exists', async () => {
    const places = createPhotonPlaceSearch(async () => ({
      features: [feature({ name: 'Carleton University', housenumber: '1125', street: 'Colonel By Drive', city: 'Ottawa' }, [-75.695, 45.38586])],
    }));
    const server = createServerFactory({
      dbPath: join(mkdtempSync(join(tmpdir(), 'ottawamcp-no-db-')), 'missing.sqlite'),
      traffic: createTrafficFeeds(async () => ({})),
      places,
    })();
    const client = new Client({ name: 'place-test', version: '0.0.0' });
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    await server.connect(serverEnd);
    await client.connect(clientEnd);

    const reply = await client.callTool({ name: 'find_place', arguments: { query: 'Carleton University' } });
    assert.notEqual(reply.isError, true);
    assert.deepEqual(reply.structuredContent, {
      places: [{ name: 'Carleton University', address: '1125 Colonel By Drive, Ottawa', latitude: 45.38586, longitude: -75.695 }],
    });
    await client.close();
  });
});
