import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { ToolError } from '../src/errors.ts';
import { createLocalPlaceSearch, type PlaceSearch, readPlaces } from '../src/places/place-index.ts';
import { createServerFactory } from '../src/server.ts';
import { readStreetGraph } from '../src/streets/street-graph.ts';
import { writeStreetGraph } from '../src/streets/streets-file.ts';
import { findPlace, findPlaceInput, findPlaceOutput } from '../src/tools/find-place.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { RENAME_OVER_OPEN_FILE } from './open-file-rename.ts';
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
    [26, 45.4215, -75.691, { name: "McDonald's", amenity: 'fast_food' }],
    [27, 45.387, -75.696, { name: 'Carleton University', amenity: 'university' }],
    [28, 45.422, -75.683, { name: 'University of Ottawa', amenity: 'university' }],
    [29, 45.416, -75.7, { 'addr:housenumber': '110A', 'addr:street': 'Bank Street' }],
    [30, 45.43, -75.72, { name: 'Laurier Street', highway: 'residential' }],
    [31, 45.431, -75.72, { name: 'North Street', highway: 'residential' }],
    [32, 45.432, -75.72, { name: 'South Road', highway: 'residential' }],
    [33, 45.433, -75.72, { name: 'East Drive', highway: 'residential' }],
    [58, 45, -75.5],
    [59, 45.04, -75.5],
    [60, 45.2, -75.8],
    [61, 45.2001, -75.8],
    [62, 45.2002, -75.8],
    [63, 45.2003, -75.8],
    [64, 45.2004, -75.8],
    [65, 45.2005, -75.8],
    [66, 45.2006, -75.8],
    [67, 45.2007, -75.8],
    [68, 45.2008, -75.8],
    [69, 45.2009, -75.8],
    [70, 45.201, -75.8],
    [71, 45.2011, -75.8],
    [72, 45.33, -75.8],
    [73, 45.33, -75.78],
    [74, 45.25, -75.65, { name: 'Aberdeen Pavilion', tourism: 'attraction' }],
    [75, 45.25135, -75.6502],
    [76, 45.25135, -75.6498],
    [77, 45.3, -75.7, { name: 'Tim Hortons', amenity: 'cafe' }],
    [78, 45.3036, -75.7, { name: 'Tim Hortons', amenity: 'cafe' }],
  ],
  [
    { refs: [1, 2, 3, 4, 1], tags: { name: 'Ottawa City Hall', amenity: 'townhall', building: 'yes', ...LAURIER } },
    { refs: [10, 11], tags: { name: 'Laurier Avenue West', highway: 'secondary' } },
    { refs: [10, 11, 12], tags: { name: 'Laurier Avenue West', highway: 'secondary' } },
    { refs: [14, 15, 16, 17, 14], tags: { name: 'Algonquin College', 'name:fr': 'Collège Algonquin', amenity: 'college' } },
    { refs: [19, 20], tags: { name: "Children's Hospital of Eastern Ontario", alt_name: 'CHEO', amenity: 'hospital' } },
    { refs: [24, 25], tags: { name: 'Rideau Centre', shop: 'mall', 'addr:housenumber': '50', 'addr:street': 'Rideau Street' } },
    { refs: [58, 59], tags: { name: 'Baseline Road', highway: 'primary' } },
    { refs: [60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71], tags: { name: 'Baseline Road', highway: 'residential' } },
    { refs: [72, 999, 73], tags: { name: 'Hunt Club Road', highway: 'secondary' } },
    { refs: [75, 76], tags: { name: 'Aberdeen Pavilion', building: 'yes' } },
  ],
);

function streetsFile(): string {
  const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-places-')), 'streets.sqlite');
  writeStreetGraph(path, readStreetGraph(OTTAWA), readPlaces(OTTAWA));
  return path;
}

const find = (places: PlaceSearch, query: string, language: 'en' | 'fr' = 'en') =>
  findPlace({ places }, findPlaceInput.parse({ query, language })).then((result) => result.places);

describe('find_place with the streets file', () => {
  test('finds addresses, landmarks and streets', async () => {
    const places = createLocalPlaceSearch(streetsFile());

    assert.deepEqual(await find(places, '110 Laurier Ave W'), [
      { name: 'Ottawa City Hall', name_en: 'Ottawa City Hall', address: '110 Laurier Avenue West', latitude: 45.4207, longitude: -75.6899 },
      { name: 'BeaverTails', name_en: 'BeaverTails', address: '110 Laurier Avenue West', latitude: 45.42119, longitude: -75.6904 },
    ]);
    assert.equal((await find(places, '110 Laurier Ave W, Ottawa'))[0]?.name, 'Ottawa City Hall');
    assert.deepEqual((await find(places, 'Laurier Avenue West'))[0], {
      name: 'Laurier Avenue West',
      name_en: 'Laurier Avenue West',
      address: null,
      latitude: 45.4196,
      longitude: -75.695,
    });
    assert.deepEqual(await find(places, '3777 Strandherd Dr'), [
      { name: '3777 Strandherd Drive', address: null, latitude: 45.2677, longitude: -75.7491 },
    ]);
    assert.equal((await find(places, 'musee canadien de l', 'fr'))[0]?.name, "Musée canadien de l'histoire");
  });

  test('puts the place called what was typed first, and the larger of two such places', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.deepEqual((await find(places, 'Algonquin College')).map((place) => place.name), ['Algonquin College', 'Algonquin College Library']);
    assert.equal((await find(places, 'CHEO'))[0]?.name, "Children's Hospital of Eastern Ontario");
  });

  test('finds a place by its French name and shows that name on the French site', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    const french = (await find(places, 'Colline du Parlement', 'fr'))[0];
    const english = (await find(places, 'Colline du Parlement'))[0];
    assert.equal(french?.name, 'Colline du Parlement');
    assert.equal(french?.name_fr, 'Colline du Parlement');
    assert.equal(english?.name, 'Parliament Hill');
    assert.equal(english?.name_en, 'Parliament Hill');
    assert.equal(english?.name_fr, 'Colline du Parlement');
    assert.equal(french?.latitude, english?.latitude);
    assert.equal(french?.longitude, english?.longitude);
    assert.equal((await find(places, 'Algonquin College', 'fr'))[0]?.name, 'Collège Algonquin');
  });

  test('drops the city only from an address, not from a name', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.deepEqual(await find(places, "Université d'Ottawa", 'fr'), []);
    assert.equal((await find(places, 'University of Ottawa'))[0]?.name, 'University of Ottawa');
    assert.equal((await find(places, '110 Laurier Avenue West, Ottawa, ON'))[0]?.name, 'Ottawa City Hall');
  });

  test('finds an address that trails a postal code or a unit', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.equal((await find(places, '110 Laurier Ave W, Ottawa, ON K1P 1J1'))[0]?.name, 'Ottawa City Hall');
    assert.equal((await find(places, '110 Laurier Ave W unit 2'))[0]?.name, 'Ottawa City Hall');
  });

  test('drops a city after a comma and keeps a city that belongs to the name', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.equal((await find(places, 'Carleton University, Ottawa'))[0]?.name, 'Carleton University');
    assert.equal((await find(places, 'University of Ottawa, Ontario'))[0]?.name, 'University of Ottawa');
  });

  test('matches a name with or without its apostrophe', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.equal((await find(places, 'McDonalds'))[0]?.name, "McDonald's");
    assert.equal((await find(places, "McDonald's"))[0]?.name, "McDonald's");
    assert.equal((await find(places, 'Childrens Hospital of Eastern Ontario'))[0]?.name, "Children's Hospital of Eastern Ontario");
  });

  test('reads French directions and a shortened street type', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.equal((await find(places, '110 avenue Laurier Ouest'))[0]?.name, 'Ottawa City Hall');
    assert.equal((await find(places, 'Nord Str'))[0]?.name, 'North Street');
    assert.equal((await find(places, 'Sud Rd'))[0]?.name, 'South Road');
    assert.equal((await find(places, 'Est Drive'))[0]?.name, 'East Drive');
    assert.equal((await find(places, 'Laurier Str'))[0]?.name, 'Laurier Street');
    assert.equal((await find(places, 'Laurier Av'))[0]?.name, 'Laurier Avenue West');
  });

  test('finds a lettered housenumber typed with a space', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.deepEqual(await find(places, '110 A Bank Street'), [
      { name: '110A Bank Street', address: null, latitude: 45.416, longitude: -75.7 },
    ]);
  });

  test('keeps a second Tim Hortons 400 m away, and one building mapped twice', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.deepEqual(await find(places, 'Tim Hortons'), [
      { name: 'Tim Hortons', name_en: 'Tim Hortons', address: null, latitude: 45.3, longitude: -75.7 },
      { name: 'Tim Hortons', name_en: 'Tim Hortons', address: null, latitude: 45.3036, longitude: -75.7 },
    ]);
    assert.deepEqual((await find(places, 'Aberdeen Pavilion')).map((place) => place.name), ['Aberdeen Pavilion']);
  });

  test('stores a street on the segment it has, and keeps the longer way of one name', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.deepEqual((await find(places, 'Baseline Road'))[0], {
      name: 'Baseline Road',
      name_en: 'Baseline Road',
      address: null,
      latitude: 45.02,
      longitude: -75.5,
    });
    assert.deepEqual((await find(places, 'Hunt Club Road'))[0], {
      name: 'Hunt Club Road',
      name_en: 'Hunt Club Road',
      address: null,
      latitude: 45.33,
      longitude: -75.79,
    });
  });

  test('reads a rebuilt street file after the searcher already found it had no places', async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-places-')), 'streets.sqlite');
    const db = new DatabaseSync(path);
    db.exec('PRAGMA user_version = 1; CREATE TABLE arrays (name TEXT PRIMARY KEY, data BLOB NOT NULL);');
    db.close();
    const places = createLocalPlaceSearch(path);
    const noIndex = (error: unknown) => error instanceof ToolError && error.code === 'NO_PLACE_INDEX';
    await assert.rejects(find(places, 'Ottawa City Hall'), noIndex);

    writeStreetGraph(path, readStreetGraph(OTTAWA), readPlaces(OTTAWA));
    assert.equal((await find(places, 'Ottawa City Hall'))[0]?.name, 'Ottawa City Hall');
  });

  test('reads a street file replaced by a rename', { skip: RENAME_OVER_OPEN_FILE }, async () => {
    const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-places-')), 'streets.sqlite');
    writeStreetGraph(path, readStreetGraph(OTTAWA), readPlaces(OTTAWA));
    const places = createLocalPlaceSearch(path);
    assert.equal((await find(places, 'Ottawa City Hall'))[0]?.name, 'Ottawa City Hall');

    const replaced = osmFile([[1, 45.42, -75.69, { name: 'Replaced Hall' }]], []);
    writeStreetGraph(path, readStreetGraph(replaced), readPlaces(replaced));
    assert.deepEqual(await find(places, 'Ottawa City Hall'), []);
    assert.equal((await find(places, 'Replaced Hall'))[0]?.name, 'Replaced Hall');
  });

  test('lists a place mapped twice nearby once', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    assert.deepEqual((await find(places, 'Rideau Centre')).map((place) => place.name), ['Rideau Centre']);
  });

  test('finds nothing for what the file does not hold', async () => {
    const places = createLocalPlaceSearch(streetsFile());
    for (const query of ['Laurier / Elgin', 'Toronto City Hall', 'K1P 1J1', 'Carelton University']) {
      assert.deepEqual(await find(places, query), [], query);
    }
  });

  test('fails with NO_PLACE_INDEX while there is no file, and when the file was built before it held places', async () => {
    const noIndex = (error: unknown) => error instanceof ToolError && error.code === 'NO_PLACE_INDEX';
    await assert.rejects(find(createLocalPlaceSearch(undefined), '110 Laurier Ave W'), noIndex);
    const missing = join(mkdtempSync(join(tmpdir(), 'ottawamcp-places-')), 'streets.sqlite');
    await assert.rejects(find(createLocalPlaceSearch(missing), '110 Laurier Ave W'), noIndex);

    const old = join(mkdtempSync(join(tmpdir(), 'ottawamcp-places-')), 'streets.sqlite');
    const db = new DatabaseSync(old);
    db.exec('PRAGMA user_version = 1; CREATE TABLE arrays (name TEXT PRIMARY KEY, data BLOB NOT NULL);');
    db.close();
    await assert.rejects(find(createLocalPlaceSearch(old), '110 Laurier Ave W'), noIndex);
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
      { name: 'Ottawa City Hall', name_en: 'Ottawa City Hall', address: '110 Laurier Avenue West', latitude: 45.4207, longitude: -75.6899 },
    ]);
  });
});
