import { deflateSync } from 'node:zlib';

type Tags = Readonly<Record<string, string>>;

const varint = (value: number): number[] => (value < 128 ? [value] : [(value % 128) + 128, ...varint(Math.floor(value / 128))]);
const zigzag = (value: number) => varint(value < 0 ? -2 * value - 1 : 2 * value);
const deltas = (values: number[]) => values.flatMap((value, i) => zigzag(value - (values[i - 1] ?? 0)));
const bytes = (field: number, content: Iterable<number>) => {
  const data = [...content];
  return [...varint(field * 8 + 2), ...varint(data.length), ...data];
};
const number = (field: number, value: number) => [...varint(field * 8), ...varint(value)];

/** A one-block OpenStreetMap PBF file with dense nodes, as real extracts store them. */
export function osmFile(nodes: [id: number, lat: number, lon: number, tags?: Tags][], ways: { refs: number[]; tags: Tags }[]): Uint8Array {
  const strings = [''];
  const indexOf = (text: string) => (strings.includes(text) ? strings.indexOf(text) : strings.push(text) - 1);
  const tagIndexes = (tags: Tags) => Object.entries(tags).map(([key, value]) => [indexOf(key), indexOf(value)] as const);

  const keysVals = nodes.flatMap(([, , , tags = {}]) => [...tagIndexes(tags).flat(), 0]);
  const dense = [
    ...bytes(1, deltas(nodes.map(([id]) => id))),
    ...bytes(8, deltas(nodes.map(([, lat]) => Math.round(lat * 1e7)))),
    ...bytes(9, deltas(nodes.map(([, , lon]) => Math.round(lon * 1e7)))),
    ...bytes(10, keysVals.flatMap(varint)),
  ];
  const wayMessages = ways.flatMap(({ refs, tags }, i) => {
    const indexes = tagIndexes(tags);
    const way = [
      ...number(1, i + 1),
      ...bytes(2, indexes.flatMap(([key]) => varint(key))),
      ...bytes(3, indexes.flatMap(([, value]) => varint(value))),
      ...bytes(8, deltas(refs)),
    ];
    return bytes(3, way);
  });
  const block = [
    ...bytes(1, strings.flatMap((text) => bytes(1, Buffer.from(text)))),
    ...bytes(2, bytes(2, dense)),
    ...bytes(2, wayMessages),
  ];
  const blob = [...number(2, block.length), ...bytes(3, deflateSync(Uint8Array.from(block)))];
  const header = [...bytes(1, Buffer.from('OSMData')), ...number(3, blob.length)];
  return Uint8Array.from([0, 0, 0, header.length, ...header, ...blob]);
}
