/** The parts of the protobuf wire format that OpenStreetMap extracts and GTFS-realtime feeds use. */

const VARINT = 0;
const FIXED64 = 1;
const BYTES = 2;
const FIXED32 = 5;

/** Calls `visit` for each field of a protobuf message, with a number for varints and floats, and bytes for everything nested. */
export function readFields(bytes: Uint8Array, visit: (field: number, value: number, nested: Uint8Array | null) => void): void {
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
        visit(field, reader.float(), null);
        break;
      default:
        throw new Error(`Unknown protobuf wire type ${key % 8}`);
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
      if (byte === undefined) throw new Error('Protobuf data ends in the middle of a number');
      value += (byte & 0x7f) * scale;
      if (byte < 0x80) return value;
      scale *= 128;
    }
  }

  signed(): number {
    const value = this.unsigned();
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
  }

  float(): number {
    const { buffer, byteOffset } = this.take(4);
    return new DataView(buffer, byteOffset, 4).getFloat32(0, true);
  }

  take(length: number): Uint8Array {
    const end = this.at + length;
    if (end > this.bytes.length) throw new Error('Protobuf data ends in the middle of a field');
    const taken = this.bytes.subarray(this.at, end);
    this.at = end;
    return taken;
  }
}

export function* signedDeltas(packed: Uint8Array): Generator<number> {
  const reader = new VarintReader(packed);
  let value = 0;
  while (!reader.done) yield (value += reader.signed());
}

export function unsignedList(packed: Uint8Array): number[] {
  const reader = new VarintReader(packed);
  const list: number[] = [];
  while (!reader.done) list.push(reader.unsigned());
  return list;
}
