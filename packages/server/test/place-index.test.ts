import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { PlaceSearch } from '../src/places/geocoder.ts';
import { createLocalPlaceSearch, readPlaces } from '../src/places/place-index.ts';
import { createServerFactory } from '../src/server.ts';
import { readStreetGraph } from '../src/streets/street-graph.ts';
import { writeStreetGraph } from '../src/streets/streets-file.ts';
import { findPlace, findPlaceInput, findPlaceOutput } from '../src/tools/find-place.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { osmFile } from './osm-file.ts';

const LAURIER = { 'addr:housenumber': '110', 'addr:street': 'Laurier Avenue West' };

const OTTAWA = osmFile(
  [
    [1, 45.4205, -75.6902],
    [2, 45.4209, -75.6902],
    [3, 45.4209, -75.6896],
    [4, 45.4205, -75.6896],
    [5, 45.42119, -75.6904, { name: 'BeaverTails', amenity: 'fast_food', ...LAURIER }],
    [6, 45.2677, -75.7491, { 'addr:housenumber': '3777', 'addr:street': 'Strandherd Drive' }],
    [7, 45.4194, -75.6941, { name: 'Laurier / Elgin', highway: 'bus_stop', public_transport: 'platform' }],
    [8, 45.4303, -75.7098, { name: "Musée canadien de l'histoire", tourism: 'museum' }],
    [9, 43.6534, -79.3841, { name: 'Toronto City Hall', amenity: 'townhall' }],
    [10, 45.4199, -75.6960],
    [11, 45.4196, -75.6950],
    [12, 45.4192, -75.6940],
    [13, 45.3496, -75.7576, { name: 'Algonquin College Library', amenity: 'library' }],
    [14, 45.3480, -75.7600],
    [15, 45.3510, -75.7600],
    [16, 45.3510, -75.7550],
    [17, 45.3480, -75.7550],
    [18, 45.4012, -75.6517, { name: 'CHEO Helipad', aeroway: 'helipad' }],
    [19, 45.4000, -75.6530],
    [20, 45.4020, -75.6500],
    [21, 45.4237, -75.7009, { name: 'Parliament Hill', 'name:fr': 'Colline du Parlement' }],
    [22, 45.4228, -75.7386, { name: 'Université du Québec en Outaouais', amenity: 'university' }],
    [23, 45.4253, -75.6918, { name: 'Rideau Centre', shop: 'mall' }],
    [24, 45.4250, -75.6925],
    [25, 45.4257, -75.6910],
  ],
  [
    { refs: [1, 2, 3, 4, 1], tags: { name: 'Ottawa City Hall', amenity: 'townhall', building: 'yes', ...LAURIER } },
    { refs: [10, 11], tags: { name: 'Laurier Avenue West', highway: 'secondary' } },
    { refs: [10, 11, 12], tags: { name: 'Laurier Avenue West', highway: 'secondary' } },
    { refs: [14, 15, 16, 17, 14], tags: { name: 'Algonquin College', 'name:fr': 'Collège Algonquin', amenity: 'college' } },
    { refs: [19, 20], tags: { name: "Children's Hospital of Eastern Ontario", alt_name: 'CHEO', amenity: 'hospital' } },
    { refs: [24, 25], tags: { name: 'Rideau Centre', shop: 'mall', 'addr:housenumber': '50', 'addr:street': 'Rideau Street' } },
  ],
);

function streetsFile(): string {
  const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-places-')), 'streets.sqlite');
  writeStreetGraph(path, readStreetGraph(OTTAWA), readPlaces(OTTAWA));
  return path;
}

/** Stands in for Photon and counts what reaches it. */
function photon() {
  const asked: string[] = [];
  const search: PlaceSearch = {
    async search(query) {
      asked.push(query);
      return [{ name: 'From Photon', address: null, latitude: 45.4, longitude: -75.7 }];
    },
  };
  return { asked, search };
}

const find = (places: PlaceSearch, query: string, language: 'en' | 'fr' = 'en') =>
  findPlace({ places }, findPlaceInput.parse({ query, language })).then((result) => result.places);

describe('find_place with the streets file', () => {
  test('finds addresses, landmarks and streets there without asking Photon', async () => {
    const fallback = photon();
    const places = createLocalPlaceSearch(streetsFile(), fallback.search);

    assert.deepEqual(await find(places, '110 Laurier Ave W'), [
      { name: 'Ottawa City Hall', address: '110 Laurier Avenue West', latitude: 45.4207, longitude: -75.6899 },
      { name: 'BeaverTails', address: '110 Laurier Avenue West', latitude: 45.42119, longitude: -75.6904 },
    ]);
    assert.equal((await find(places, '110 Laurier Ave W, Ottawa'))[0]?.name, 'Ottawa City Hall');
    assert.deepEqual((await find(places, 'Laurier Avenue West'))[0], {
      name: 'Laurier Avenue West',
      address: null,
      latitude: 45.4196,
      longitude: -75.695,
    });
    assert.deepEqual(await find(places, '3777 Strandherd Dr'), [
      { name: '3777 Strandherd Drive', address: null, latitude: 45.2677, longitude: -75.7491 },
    ]);
    assert.equal((await find(places, 'musee canadien de l', 'fr'))[0]?.name, "Musée canadien de l'histoire");
    assert.deepEqual(fallback.asked, []);
  });

  test('puts the place called what was typed first, and the larger of two such places', async () => {
    const places = createLocalPlaceSearch(streetsFile(), photon().search);
    assert.deepEqual((await find(places, 'Algonquin College')).map((place) => place.name), ['Algonquin College', 'Algonquin College Library']);
    assert.equal((await find(places, 'CHEO'))[0]?.name, "Children's Hospital of Eastern Ontario");
  });

  test('finds a place by its French name and shows that name on the French site', async () => {
    const places = createLocalPlaceSearch(streetsFile(), photon().search);
    assert.equal((await find(places, 'Colline du Parlement', 'fr'))[0]?.name, 'Colline du Parlement');
    assert.equal((await find(places, 'Colline du Parlement'))[0]?.name, 'Parliament Hill');
    assert.equal((await find(places, 'Algonquin College', 'fr'))[0]?.name, 'Collège Algonquin');
  });

  test('drops the city only from an address, not from a name', async () => {
    const fallback = photon();
    const places = createLocalPlaceSearch(streetsFile(), fallback.search);
    assert.deepEqual((await find(places, "Université d'Ottawa", 'fr')).map((place) => place.name), ['From Photon']);
    assert.equal((await find(places, '110 Laurier Avenue West, Ottawa, ON'))[0]?.name, 'Ottawa City Hall');
  });

  test('lists a place mapped twice nearby once', async () => {
    const places = createLocalPlaceSearch(streetsFile(), photon().search);
    assert.deepEqual((await find(places, 'Rideau Centre')).map((place) => place.name), ['Rideau Centre']);
  });

  test('asks Photon for what the file does not hold', async () => {
    const fallback = photon();
    const places = createLocalPlaceSearch(streetsFile(), fallback.search);
    for (const query of ['Laurier / Elgin', 'Toronto City Hall', 'K1P 1J1']) {
      assert.deepEqual((await find(places, query)).map((place) => place.name), ['From Photon'], query);
    }
    assert.deepEqual(fallback.asked, ['Laurier / Elgin', 'Toronto City Hall', 'K1P 1J1']);
  });

  test('asks Photon while there is no file, and when the file was built before it held places', async () => {
    const fallback = photon();
    const missing = join(mkdtempSync(join(tmpdir(), 'ottawamcp-places-')), 'streets.sqlite');
    assert.equal((await find(createLocalPlaceSearch(missing, fallback.search), '110 Laurier Ave W'))[0]?.name, 'From Photon');

    const old = join(mkdtempSync(join(tmpdir(), 'ottawamcp-places-')), 'streets.sqlite');
    const db = new DatabaseSync(old);
    db.exec('PRAGMA user_version = 1; CREATE TABLE arrays (name TEXT PRIMARY KEY, data BLOB NOT NULL);');
    db.close();
    assert.equal((await find(createLocalPlaceSearch(old, fallback.search), '110 Laurier Ave W'))[0]?.name, 'From Photon');
    assert.equal(fallback.asked.length, 2);
  });

  test('is what the server searches when it is given the file', async () => {
    const server = createServerFactory({
      dbPath: join(mkdtempSync(join(tmpdir(), 'ottawamcp-no-db-')), 'missing.sqlite'),
      streetsPath: streetsFile(),
      traffic: createTrafficFeeds(async () => ({})),
    })();
    const client = new Client({ name: 'place-index-test', version: '0.0.0' });
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    await server.connect(serverEnd);
    await client.connect(clientEnd);
    const reply = await client.callTool({ name: 'find_place', arguments: { query: 'Ottawa City Hall', limit: 1 } });
    await client.close();
    assert.deepEqual(findPlaceOutput.parse(reply.structuredContent).places, [
      { name: 'Ottawa City Hall', address: '110 Laurier Avenue West', latitude: 45.4207, longitude: -75.6899 },
    ]);
  });
});
