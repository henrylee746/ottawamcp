import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isWalkable, readStreetGraph } from '../src/streets/street-graph.ts';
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
