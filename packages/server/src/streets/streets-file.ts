import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultDataDir } from '../data-dir.ts';
import { type PlaceRecord, writePlaces } from '../places/place-index.ts';
import type { StreetGraph } from './street-graph.ts';
import { createStreets, type Streets } from './streets.ts';

/** Stored as `PRAGMA user_version`. Raise it whenever the arrays change meaning. */
const FORMAT_VERSION = 1;

/** `OTTAWA_STREETS_DB`, else `streets.sqlite` in the data folder (`packages/server/data` in a checkout). */
export function streetsDbPath(): string {
  return process.env['OTTAWA_STREETS_DB'] || join(defaultDataDir(), 'streets.sqlite');
}

/** Writes the graph and the places `find_place` searches next to `path` and renames, so a crash leaves the previous file intact. */
export function writeStreetGraph(path: string, graph: StreetGraph, places: Iterable<PlaceRecord> = []): void {
  mkdirSync(dirname(path), { recursive: true });
  const temp = `${path}.tmp-${process.pid}`;
  rmSync(temp, { force: true });
  try {
    const db = new DatabaseSync(temp);
    try {
      db.exec(`PRAGMA user_version = ${FORMAT_VERSION}; CREATE TABLE arrays (name TEXT PRIMARY KEY, data BLOB NOT NULL);`);
      const insert = db.prepare('INSERT INTO arrays VALUES (?, ?)');
      for (const [name, { buffer, byteOffset, byteLength }] of Object.entries(graph)) {
        // Node 22 binds a zero-length Uint8Array as NULL, which the NOT NULL column rejects.
        if (byteLength === 0) db.prepare('INSERT INTO arrays VALUES (?, zeroblob(0))').run(name);
        else insert.run(name, new Uint8Array(buffer, byteOffset, byteLength));
      }
      writePlaces(db, places);
    } finally {
      db.close();
    }
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}

/** Reads the file built by `bun run build:streets`, or returns null when there is none this version can read. */
export function openStreets(path: string): Streets | null {
  if (!existsSync(path)) return null;
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (db.prepare('PRAGMA user_version').get()?.['user_version'] !== FORMAT_VERSION) {
      console.error(`${path} was built by another version of ottawamcp, so walks are estimated. Rebuild it with bun run build:streets.`);
      return null;
    }
    const query = db.prepare('SELECT data FROM arrays WHERE name = ?');
    const bytes = (name: keyof StreetGraph): ArrayBuffer => {
      const data = query.get(name)?.['data'];
      if (!(data instanceof Uint8Array)) throw new Error(`${path} has no ${name}; rebuild it with bun run build:streets`);
      return new Uint8Array(data).buffer;
    };
    return createStreets({
      lat: new Float64Array(bytes('lat')),
      lon: new Float64Array(bytes('lon')),
      edgesFrom: new Int32Array(bytes('edgesFrom')),
      target: new Int32Array(bytes('target')),
      metres: new Float32Array(bytes('metres')),
    });
  } finally {
    db.close();
  }
}
