import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bikeOneWay, isCyclable, isWalkable, readBikeGraph, readStreetGraph } from '../src/streets/street-graph.ts';
import { createStreets } from '../src/streets/streets.ts';
import { openBikeStreets, openStreets, writeStreetGraph } from '../src/streets/streets-file.ts';
import { osmFile } from './osm-file.ts';

test('keeps what people may walk on', () => {
  const walkable = (tags: Record<string, string>) => isWalkable(new Map(Object.entries(tags)));
  for (const tags of [
    { highway: 'residential' },
    { highway: 'footway' },
    { highway: 'steps' },
    { highway: 'cycleway' },
    { railway: 'platform' },
    { highway: 'service', access: 'private', foot: 'yes' },
    { highway: 'busway', foot: 'designated' },
  ]) assert.equal(walkable(tags), true, JSON.stringify(tags));
  for (const tags of [
    { building: 'yes' },
    { highway: 'motorway' },
    { highway: 'busway' },
    { highway: 'service', access: 'no', bus: 'yes' },
    { highway: 'primary', foot: 'no' },
    { highway: 'construction', foot: 'yes' },
  ]) assert.equal(walkable(tags), false, JSON.stringify(tags));
});

test('reads an OpenStreetMap file into one connected graph', () => {
  // Real node ids need more than 32 bits. Node 99 is past the border of the extract, and the last path touches nothing.
  const big = 12_000_000_000;
  const graph = readStreetGraph(
    osmFile(
      [[1, 45.4, -75.7], [2, 45.401, -75.7], [big, 45.401, -75.699], [big + 1, 45.5, -75.5], [big + 2, 45.5001, -75.5]],
      [
        { refs: [1, 2, big, 99], tags: { highway: 'residential' } },
        { refs: [1, big], tags: { highway: 'motorway' } },
        { refs: [big + 1, big + 2], tags: { highway: 'footway' } },
      ],
    ),
  );
  assert.deepEqual([...graph.lat].map((lat, i) => [lat.toFixed(4), graph.lon[i]!.toFixed(4)]), [
    ['45.4000', '-75.7000'],
    ['45.4010', '-75.7000'],
    ['45.4010', '-75.6990'],
  ]);
  assert.equal(graph.target.length, 4);
  assert.ok(Math.abs(graph.metres[0]! - 111.2) < 0.1);
});

test('keeps a far hairpin and leaves out a near one and a two-node footway', () => {
  const avenue = Array.from({ length: 8 }, (_, i) => [i + 1, 45.4, -75.7 + i * 0.001] as [number, number, number]);
  const far = [
    [11, 45.45, -75.7],
    [12, 45.45, -75.69],
    [13, 45.451, -75.695],
  ] as [number, number, number][];
  const near = [
    [21, 45.4004, -75.7],
    [22, 45.4004, -75.699],
    [23, 45.401, -75.6995],
  ] as [number, number, number][];
  const footway = [
    [31, 45.46, -75.7],
    [32, 45.4601, -75.7],
  ] as [number, number, number][];
  const graph = readStreetGraph(
    osmFile([...avenue, ...far, ...near, ...footway], [
      { refs: avenue.map(([id]) => id), tags: { highway: 'residential' } },
      { refs: [11, 12, 13], tags: { highway: 'footway' } },
      { refs: [21, 22, 23], tags: { highway: 'footway' } },
      { refs: [31, 32], tags: { highway: 'footway' } },
    ]),
  );
  assert.equal(graph.lat.length, avenue.length + far.length);
  assert.ok([...graph.lat].some((lat) => lat > 45.44));
  assert.ok([...graph.lat].every((lat) => Math.abs(lat - 45.4004) > 0.0002 && lat < 45.46));
});

test('refuses a file that was cut short', () => {
  const file = osmFile([[1, 45.4, -75.7], [2, 45.401, -75.7]], [{ refs: [1, 2], tags: { highway: 'residential' } }]);
  assert.throws(() => readStreetGraph(file.subarray(0, file.length - 10)), /cut short/);
});

test('keeps what people may bike on and excludes footways, steps and dismount ways', () => {
  const cyclable = (tags: Record<string, string>) => isCyclable(new Map(Object.entries(tags)));
  for (const tags of [
    { highway: 'residential' },
    { highway: 'cycleway' },
    { highway: 'path', bicycle: 'designated' },
    { highway: 'footway', bicycle: 'yes' },
    { highway: 'pedestrian', bicycle: 'permissive' },
    { highway: 'service', access: 'private', bicycle: 'yes' },
  ]) assert.equal(cyclable(tags), true, JSON.stringify(tags));
  for (const tags of [
    { building: 'yes' },
    { highway: 'footway' },
    { highway: 'steps' },
    { highway: 'pedestrian' },
    { railway: 'platform' },
    { highway: 'motorway' },
    { highway: 'busway' },
    { highway: 'primary', bicycle: 'no' },
    { highway: 'path', bicycle: 'dismount' },
    { highway: 'construction', bicycle: 'yes' },
  ]) assert.equal(cyclable(tags), false, JSON.stringify(tags));
});

test('stores an optional bike graph in streets.sqlite while keeping walk-only files readable', () => {
  const file = osmFile(
    [[1, 45.4, -75.7], [2, 45.401, -75.7], [3, 45.402, -75.7]],
    [
      { refs: [1, 2], tags: { highway: 'cycleway' } },
      { refs: [2, 3], tags: { highway: 'steps' } },
    ],
  );
  const walkGraph = readStreetGraph(file);
  const bikeGraph = readBikeGraph(file);
  assert.equal(walkGraph.lat.length, 3);
  assert.equal(bikeGraph.lat.length, 2);

  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-bike-db-'));
  const walkOnlyPath = join(dir, 'walk-only.sqlite');
  writeStreetGraph(walkOnlyPath, walkGraph);
  assert.ok(openStreets(walkOnlyPath));
  assert.equal(openBikeStreets(walkOnlyPath), null);

  const bothPath = join(dir, 'both.sqlite');
  writeStreetGraph(bothPath, walkGraph, [], bikeGraph);
  assert.ok(openStreets(bothPath));
  assert.ok(openBikeStreets(bothPath));
});

test('interprets OSM one-way rules for bicycles including contraflow exceptions', () => {
  const dir = (tags: Record<string, string>) => bikeOneWay(new Map(Object.entries(tags)));
  assert.equal(dir({ highway: 'residential' }), 0);
  assert.equal(dir({ highway: 'residential', oneway: 'yes' }), 1);
  assert.equal(dir({ highway: 'residential', oneway: '-1' }), -1);
  assert.equal(dir({ highway: 'residential', oneway: 'no' }), 0);
  assert.equal(dir({ highway: 'residential', oneway: 'yes', 'oneway:bicycle': 'no' }), 0);
  assert.equal(dir({ highway: 'residential', oneway: 'no', 'oneway:bicycle': 'yes' }), 1);
  assert.equal(dir({ highway: 'residential', 'oneway:bicycle': '-1' }), -1);
  assert.equal(dir({ highway: 'residential', oneway: 'yes', cycleway: 'opposite_lane' }), 0);
  assert.equal(dir({ highway: 'residential', oneway: 'yes', 'cycleway:left': 'opposite' }), 0);
  assert.equal(dir({ highway: 'primary', junction: 'roundabout' }), 1);
});

test('bike routing respects one-way direction while walking stays two-way', () => {
  // West (1) -> East (2) is one-way eastbound; South (3) -> North (4) gives a longer return loop only when present.
  const oneWayFile = osmFile(
    [[1, 45.4, -75.702], [2, 45.4, -75.7]],
    [{ refs: [1, 2], tags: { highway: 'residential', oneway: 'yes' } }],
  );
  const walk = createStreets(readStreetGraph(oneWayFile));
  const bike = createStreets(readBikeGraph(oneWayFile));
  const west = { lat: 45.4, lon: -75.702 };
  const midWest = { lat: 45.4, lon: -75.7015 };
  const midEast = { lat: 45.4, lon: -75.7005 };
  const east = { lat: 45.4, lon: -75.7 };

  // Walking goes both ways.
  assert.ok(walk.walksFrom([walk.join(east)!], 500).metresTo(walk.join(west)!));
  // Biking goes forward (west -> east) and along same edge forward, never backward.
  assert.ok(bike.walksFrom([bike.join(west)!], 500).metresTo(bike.join(east)!));
  assert.equal(bike.walksFrom([bike.join(east)!], 500).metresTo(bike.join(west)!), null);
  assert.ok(bike.walksFrom([bike.join(midWest)!], 500).metresTo(bike.join(midEast)!));
  assert.equal(bike.walksFrom([bike.join(midEast)!], 500).metresTo(bike.join(midWest)!), null);

  // oneway=-1 allows reverse only, and contraflow keeps both ways.
  const reverseFile = osmFile(
    [[1, 45.4, -75.702], [2, 45.4, -75.7]],
    [{ refs: [1, 2], tags: { highway: 'residential', oneway: '-1' } }],
  );
  const reverseBike = createStreets(readBikeGraph(reverseFile));
  assert.ok(reverseBike.walksFrom([reverseBike.join(east)!], 500).metresTo(reverseBike.join(west)!));
  assert.equal(reverseBike.walksFrom([reverseBike.join(west)!], 500).metresTo(reverseBike.join(east)!), null);

  const contraflowFile = osmFile(
    [[1, 45.4, -75.702], [2, 45.4, -75.7]],
    [{ refs: [1, 2], tags: { highway: 'residential', oneway: 'yes', 'oneway:bicycle': 'no' } }],
  );
  const contraflowBike = createStreets(readBikeGraph(contraflowFile));
  assert.ok(contraflowBike.walksFrom([contraflowBike.join(east)!], 500).metresTo(contraflowBike.join(west)!));
  assert.ok(contraflowBike.walksFrom([contraflowBike.join(west)!], 500).metresTo(contraflowBike.join(east)!));
});

test('bike routing detours around a one-way street instead of going the wrong way', () => {
  const loopFile = osmFile(
    [
      [1, 45.4, -75.702],
      [2, 45.4, -75.7],
      [3, 45.401, -75.7],
      [4, 45.401, -75.702],
    ],
    [
      { refs: [1, 2], tags: { highway: 'residential', oneway: 'yes' } },
      { refs: [2, 3, 4, 1], tags: { highway: 'residential' } },
    ],
  );
  const bike = createStreets(readBikeGraph(loopFile));
  const west = { lat: 45.4, lon: -75.702 };
  const east = { lat: 45.4, lon: -75.7 };
  const forward = bike.walksFrom([bike.join(west)!], 1000).metresTo(bike.join(east)!);
  const backward = bike.walksFrom([bike.join(east)!], 1000).metresTo(bike.join(west)!);
  assert.ok(forward !== null && backward !== null);
  assert.ok(backward > forward * 2, `expected detour ${backward} to exceed twice direct ${forward}`);
});

test('a search still gives its own distances and paths after another search', () => {
  const line = osmFile(
    [[1, 45.4, -75.704], [2, 45.4, -75.702], [3, 45.4, -75.7], [4, 45.4, -75.698]],
    [{ refs: [1, 2, 3, 4], tags: { highway: 'residential' } }],
  );
  const walk = createStreets(readStreetGraph(line));
  const [west, middle, east] = [-75.704, -75.7015, -75.698].map((lon) => walk.join({ lat: 45.4, lon })!);
  const fromWest = walk.walksFrom([west!], 1000);
  const alone = { metres: fromWest.metresTo(middle!), path: fromWest.pathTo(middle!) };
  // 0.0025 degrees of longitude here is about 195 m, and 0.0035 is about 273 m.
  assert.ok(Math.abs(alone.metres! - 195) < 2);

  const fromEast = walk.walksFrom([east!], 250);
  assert.equal(fromEast.metresTo(middle!), null);
  assert.equal(fromEast.metresTo(west!), null);
  assert.deepEqual(fromWest.pathTo(middle!), alone.path);
  assert.equal(fromWest.metresTo(middle!), alone.metres);
  assert.equal(fromEast.metresTo(middle!), null);
});
