import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { isWalkable, readStreetGraph } from '../src/streets/street-graph.ts';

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

const varint = (value: number): number[] => (value < 128 ? [value] : [(value % 128) + 128, ...varint(Math.floor(value / 128))]);
const zigzag = (value: number) => varint(value < 0 ? -2 * value - 1 : 2 * value);
const deltas = (values: number[]) => values.flatMap((value, i) => zigzag(value - (values[i - 1] ?? 0)));
const bytes = (field: number, content: Iterable<number>) => {
  const data = [...content];
  return [...varint(field * 8 + 2), ...varint(data.length), ...data];
};
const number = (field: number, value: number) => [...varint(field * 8), ...varint(value)];

function osmFile(nodes: [id: number, lat: number, lon: number][], ways: { refs: number[]; highway: string }[]): Uint8Array {
  const strings = ['', 'highway', ...ways.map((way) => way.highway)];
  const dense = [
    ...bytes(1, deltas(nodes.map(([id]) => id))),
    ...bytes(8, deltas(nodes.map(([, lat]) => Math.round(lat * 1e7)))),
    ...bytes(9, deltas(nodes.map(([, , lon]) => Math.round(lon * 1e7)))),
  ];
  const block = [
    ...bytes(1, strings.flatMap((text) => bytes(1, Buffer.from(text)))),
    ...bytes(2, bytes(2, dense)),
    ...bytes(2, ways.flatMap(({ refs }, i) => bytes(3, [...number(1, i + 1), ...bytes(2, [1]), ...bytes(3, [i + 2]), ...bytes(8, deltas(refs))]))),
  ];
  const blob = [...number(2, block.length), ...bytes(3, deflateSync(Uint8Array.from(block)))];
  const header = [...bytes(1, Buffer.from('OSMData')), ...number(3, blob.length)];
  return Uint8Array.from([0, 0, 0, header.length, ...header, ...blob]);
}

test('reads an OpenStreetMap file into one connected graph', () => {
  // Real node ids need more than 32 bits. Node 99 is past the border of the extract, and the last path touches nothing.
  const big = 12_000_000_000;
  const graph = readStreetGraph(
    osmFile(
      [[1, 45.4, -75.7], [2, 45.401, -75.7], [big, 45.401, -75.699], [big + 1, 45.5, -75.5], [big + 2, 45.5001, -75.5]],
      [
        { refs: [1, 2, big, 99], highway: 'residential' },
        { refs: [1, big], highway: 'motorway' },
        { refs: [big + 1, big + 2], highway: 'footway' },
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
  const file = osmFile([[1, 45.4, -75.7], [2, 45.401, -75.7]], [{ refs: [1, 2], highway: 'residential' }]);
  assert.throws(() => readStreetGraph(file.subarray(0, file.length - 10)), /cut short/);
});
