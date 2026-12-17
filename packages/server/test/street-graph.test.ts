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

test('refuses a file that was cut short', () => {
  const file = osmFile([[1, 45.4, -75.7], [2, 45.401, -75.7]], [{ refs: [1, 2], tags: { highway: 'residential' } }]);
  assert.throws(() => readStreetGraph(file.subarray(0, file.length - 10)), /cut short/);
});
