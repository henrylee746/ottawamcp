import { inflateSync } from 'node:zlib';

/** The parts of the OpenStreetMap PBF format needed to read ways and where their nodes are. */

export type OsmWay = { readonly tags: ReadonlyMap<string, string>; readonly nodes: readonly number[] };

const VARINT = 0;
const FIXED64 = 1;
const BYTES = 2;
const FIXED32 = 5;

/** Calls `visit` for each field of a protobuf message, with a number for varints and bytes for everything nested. */
function readFields(bytes: Uint8Array, visit: (field: number, value: number, nested: Uint8Array | null) => void): void {
  const reader = new VarintReader(bytes);
  while (!reader.done) {
    const key = reader.unsigned();
    const field = Math.floor(key / 8);
    switch (key % 8) {
      case VARINT:
        visit(field, reader.unsigned(), null);
        break;
      case BYTES:
        visit(field, 0, reader.take(reader.unsigned()));
        break;
      case FIXED64:
        reader.take(8);
        break;
      case FIXED32:
        reader.take(4);
        break;
      default:
        throw new Error(`OSM file has an unknown protobuf wire type ${key % 8}`);
    }
  }
}

class VarintReader {
  private at = 0;
  private readonly bytes: Uint8Array;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  get done(): boolean {
    return this.at >= this.bytes.length;
  }

  /** Multiplies instead of shifting because node ids need more than 32 bits. */
  unsigned(): number {
    let value = 0;
    let scale = 1;
    for (;;) {
      const byte = this.bytes[this.at++];
      if (byte === undefined) throw new Error('OSM file ends in the middle of a number');
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
      scale *= 128;
    }
  }

  signed(): number {
    const value = this.unsigned();
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
  }

  take(length: number): Uint8Array {
    const end = this.at + length;
    if (end > this.bytes.length) throw new Error('OSM file ends in the middle of a block');
    const taken = this.bytes.subarray(this.at, end);
    this.at = end;
    return taken;
  }
}

function* signedDeltas(packed: Uint8Array): Generator<number> {
  const reader = new VarintReader(packed);
  let value = 0;
  while (!reader.done) yield (value += reader.signed());
}

function unsignedList(packed: Uint8Array): number[] {
  const reader = new VarintReader(packed);
  const list: number[] = [];
  while (!reader.done) list.push(reader.unsigned());
  return list;
}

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

/** Calls `visit` with the id and degrees of every node. Reads only the dense form, which all current extracts use. */
export function readNodes(file: Uint8Array, visit: (id: number, lat: number, lon: number) => void): void {
  for (const block of dataBlocks(file)) {
    let granularity = 100;
    let latOffset = 0;
    let lonOffset = 0;
    const dense: Uint8Array[] = [];
    readFields(block, (field, value, nested) => {
      if (field === 2 && nested) readFields(nested, (kind, _v, nodes) => void (kind === 2 && nodes && dense.push(nodes)));
      if (field === 17) granularity = value;
      if (field === 19) latOffset = value;
      if (field === 20) lonOffset = value;
    });
    for (const nodes of dense) {
      let ids: Uint8Array = new Uint8Array();
      let lats: Uint8Array = new Uint8Array();
      let lons: Uint8Array = new Uint8Array();
      readFields(nodes, (field, _value, nested) => {
        if (field === 1 && nested) ids = nested;
        if (field === 8 && nested) lats = nested;
        if (field === 9 && nested) lons = nested;
      });
      const latitudes = signedDeltas(lats);
      const longitudes = signedDeltas(lons);
      for (const id of signedDeltas(ids)) {
        const lat = (latOffset + granularity * latitudes.next().value!) / 1e9;
        const lon = (lonOffset + granularity * longitudes.next().value!) / 1e9;
        visit(id, lat, lon);
      }
    }
  }
}
