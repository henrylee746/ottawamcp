import { inflateSync } from 'node:zlib';
import { readFields, signedDeltas, unsignedList } from '../protobuf.ts';

/** The parts of the OpenStreetMap PBF format needed to read ways and tagged nodes. */

export type OsmWay = { readonly tags: ReadonlyMap<string, string>; readonly nodes: readonly number[] };

function* dataBlocks(file: Uint8Array): Generator<Uint8Array> {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  for (let at = 0; at < file.length; ) {
    const headerEnd = at + 4 + view.getUint32(at);
    let type = '';
    let size = 0;
    readFields(file.subarray(at + 4, headerEnd), (field, value, nested) => {
      if (field === 1 && nested) type = Buffer.from(nested).toString('utf8');
      if (field === 3) size = value;
    });
    if (headerEnd + size > file.length) throw new Error('OSM file is cut short');
    if (type === 'OSMData') yield unpackBlob(file.subarray(headerEnd, headerEnd + size));
    at = headerEnd + size;
  }
}

function unpackBlob(blob: Uint8Array): Uint8Array {
  let data: Uint8Array | null = null;
  readFields(blob, (field, _value, nested) => {
    if (field === 1) data = nested;
    if (field === 3 && nested) data = inflateSync(nested);
  });
  if (!data) throw new Error('OSM file uses a compression other than zlib');
  return data;
}

/** Every way for which `keep` accepts the tags. */
export function* readWays(file: Uint8Array, keep: (tags: ReadonlyMap<string, string>) => boolean): Generator<OsmWay> {
  for (const block of dataBlocks(file)) {
    let strings: string[] = [];
    const ways: Uint8Array[] = [];
    readFields(block, (field, _value, nested) => {
      if (field === 1 && nested) strings = readStrings(nested);
      if (field === 2 && nested) readFields(nested, (kind, _v, way) => void (kind === 3 && way && ways.push(way)));
    });
    for (const way of ways) {
      let keys: number[] = [];
      let values: number[] = [];
      let refs: Uint8Array | null = null;
      readFields(way, (field, _value, nested) => {
        if (field === 2 && nested) keys = unsignedList(nested);
        if (field === 3 && nested) values = unsignedList(nested);
        if (field === 8) refs = nested;
      });
      const tags = new Map(keys.map((key, i) => [strings[key]!, strings[values[i]!]!]));
      if (refs && keep(tags)) yield { tags, nodes: [...signedDeltas(refs)] };
    }
  }
}

function readStrings(table: Uint8Array): string[] {
  const strings: string[] = [];
  readFields(table, (field, _value, nested) => void (field === 1 && nested && strings.push(Buffer.from(nested).toString('utf8'))));
  return strings;
}

const NO_TAGS: ReadonlyMap<string, string> = new Map();

/** Calls `visit` with the id, degrees and tags of every node. Reads only the dense form, which all current extracts use. */
export function readNodes(
  file: Uint8Array,
  visit: (id: number, lat: number, lon: number, tags: ReadonlyMap<string, string>) => void,
): void {
  for (const block of dataBlocks(file)) {
    let strings: string[] = [];
    let granularity = 100;
    let latOffset = 0;
    let lonOffset = 0;
    const dense: Uint8Array[] = [];
    readFields(block, (field, value, nested) => {
      if (field === 1 && nested) strings = readStrings(nested);
      if (field === 2 && nested) readFields(nested, (kind, _v, nodes) => void (kind === 2 && nodes && dense.push(nodes)));
      if (field === 17) granularity = value;
      if (field === 19) latOffset = value;
      if (field === 20) lonOffset = value;
    });
    for (const nodes of dense) {
      let ids: Uint8Array = new Uint8Array();
      let lats: Uint8Array = new Uint8Array();
      let lons: Uint8Array = new Uint8Array();
      let keysVals: number[] = [];
      readFields(nodes, (field, _value, nested) => {
        if (field === 1 && nested) ids = nested;
        if (field === 8 && nested) lats = nested;
        if (field === 9 && nested) lons = nested;
        if (field === 10 && nested) keysVals = unsignedList(nested);
      });
      const latitudes = signedDeltas(lats);
      const longitudes = signedDeltas(lons);
      // Each node's tags are key and value string indexes, ended by a 0. A block of untagged nodes may leave them out.
      let at = 0;
      for (const id of signedDeltas(ids)) {
        const lat = (latOffset + granularity * latitudes.next().value!) / 1e9;
        const lon = (lonOffset + granularity * longitudes.next().value!) / 1e9;
        let tags = NO_TAGS;
        if (keysVals[at]) {
          const found = new Map<string, string>();
          for (; keysVals[at]; at += 2) found.set(strings[keysVals[at]!]!, strings[keysVals[at + 1]!]!);
          tags = found;
        }
        at++;
        visit(id, lat, lon, tags);
      }
    }
  }
}
