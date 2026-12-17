import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { readNodes, readWays } from '../streets/osm-pbf.ts';
import { type GeocodedPlace, insideOttawaBbox, normalizeText, NOISY_OSM_VALUES, type PlaceSearch, roundCoord } from './geocoder.ts';

/** One address or named place from OpenStreetMap. A street is a record with a name and no address. */
export type PlaceRecord = {
  readonly name: string | null;
  readonly street: string | null;
  readonly housenumber: string | null;
  readonly lat: number;
  readonly lon: number;
};

/** Spelled the way Canada Post abbreviates them, so "Ave W" and "Avenue West" match each other. */
const SHORT_WORDS: Readonly<Record<string, string>> = {
  avenue: 'ave', street: 'st', road: 'rd', drive: 'dr', boulevard: 'blvd', crescent: 'cres', court: 'crt',
  place: 'pl', lane: 'ln', parkway: 'pkwy', terrace: 'terr', circle: 'circ', private: 'pvt', highway: 'hwy',
  square: 'sq', west: 'w', east: 'e', north: 'n', south: 's', saint: 'st', sainte: 'ste', boul: 'blvd', chemin: 'ch',
};
/** Words people add to an address that OpenStreetMap keeps elsewhere. */
const AREA_WORDS = new Set(['ottawa', 'gatineau', 'ontario', 'on', 'quebec', 'qc', 'canada']);

function words(text: string): string[] {
  return normalizeText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
    .map((word) => SHORT_WORDS[word] ?? word);
}

function placeOf(tags: ReadonlyMap<string, string>): Omit<PlaceRecord, 'lat' | 'lon'> | null {
  if (tags.has('public_transport')) return null;
  for (const key of ['highway', 'railway']) {
    const value = tags.get(key);
    if (value !== undefined && NOISY_OSM_VALUES.has(value)) return null;
  }
  const name = tags.get('name')?.trim() || null;
  const housenumber = tags.get('addr:housenumber')?.trim() || null;
  const street = tags.get('addr:street')?.trim() || null;
  if (housenumber && street) return { name, street, housenumber };
  return name ? { name, street: null, housenumber: null } : null;
}

function range(values: readonly number[]): [min: number, max: number] {
  return [Math.min(...values), Math.max(...values)];
}

/** Every address, named place and named street in an OpenStreetMap extract, inside the Ottawa-Gatineau box. */
export function readPlaces(osmFile: Uint8Array): PlaceRecord[] {
  const found: { record: PlaceRecord; size: number }[] = [];
  const keep = (record: PlaceRecord, size = 0) => void (insideOttawaBbox(record.lat, record.lon) && found.push({ record, size }));

  const ways: { place: Omit<PlaceRecord, 'lat' | 'lon'>; nodes: readonly number[] }[] = [];
  /** A street is mapped as many ways: keep the longest one of each name. */
  const streets = new Map<string, { name: string; nodes: readonly number[] }>();
  for (const way of readWays(osmFile, (tags) => placeOf(tags) !== null)) {
    const place = placeOf(way.tags)!;
    if (way.tags.has('highway') && place.name && !place.housenumber) {
      const key = normalizeText(place.name);
      if ((streets.get(key)?.nodes.length ?? 0) < way.nodes.length) streets.set(key, { name: place.name, nodes: way.nodes });
    } else {
      ways.push({ place, nodes: way.nodes });
    }
  }

  const wanted = new Set([...ways.flatMap((way) => way.nodes), ...[...streets.values()].map(({ nodes }) => nodes[nodes.length >> 1]!)]);
  const positions = new Map<number, readonly [lat: number, lon: number]>();
  readNodes(osmFile, (id, lat, lon, tags) => {
    if (wanted.has(id)) positions.set(id, [lat, lon]);
    const place = tags.size > 0 ? placeOf(tags) : null;
    if (place) keep({ ...place, lat, lon });
  });

  for (const { place, nodes } of ways) {
    const known = nodes.map((node) => positions.get(node)).filter((position) => position !== undefined);
    if (known.length === 0) continue;
    const [south, north] = range(known.map(([lat]) => lat));
    const [west, east] = range(known.map(([, lon]) => lon));
    keep({ ...place, lat: (south + north) / 2, lon: (west + east) / 2 }, (north - south) * (east - west));
  }
  for (const { name, nodes } of streets.values()) {
    const middle = positions.get(nodes[nodes.length >> 1]!);
    if (middle) keep({ name, street: null, housenumber: null, lat: middle[0], lon: middle[1] });
  }
  // Search breaks ties in this order: an address itself, then the largest thing mapped there, such as the
  // building rather than a shop inside it.
  found.sort((a, b) => Number(a.record.name !== null) - Number(b.record.name !== null) || b.size - a.size);
  return found.map(({ record }) => record);
}

/** Adds the `places` table to a file being written. */
export function writePlaces(db: DatabaseSync, records: Iterable<PlaceRecord>): void {
  db.exec(
    'CREATE VIRTUAL TABLE places USING fts5(name_words, address_words, name UNINDEXED, street UNINDEXED, housenumber UNINDEXED, lat UNINDEXED, lon UNINDEXED)',
  );
  const insert = db.prepare('INSERT INTO places VALUES (?, ?, ?, ?, ?, ?, ?)');
  db.exec('BEGIN');
  for (const { name, street, housenumber, lat, lon } of records) {
    const address = [housenumber, street].filter((part) => part !== null).join(' ');
    insert.run(words(name ?? '').join(' '), words(address).join(' '), name, street, housenumber, lat, lon);
  }
  db.exec('COMMIT');
}

function toGeocoded(record: PlaceRecord): GeocodedPlace {
  const address = record.housenumber && record.street ? `${record.housenumber} ${record.street}` : null;
  return {
    name: record.name ?? address!,
    address: record.name ? address : null,
    latitude: roundCoord(record.lat),
    longitude: roundCoord(record.lon),
  };
}

/**
 * Searches the places in the file `bun run build:streets` writes, and asks `fallback` when they hold no match. Until that
 * file exists every search goes to `fallback`; a file built before it held places counts as none.
 */
export function createLocalPlaceSearch(path: string, fallback: PlaceSearch): PlaceSearch {
  let index: DatabaseSync | null | undefined;
  const open = (): DatabaseSync | null => {
    if (index !== undefined) return index;
    if (!existsSync(path)) return null;
    index = new DatabaseSync(path, { readOnly: true });
    if (index.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'places'").get() === undefined) {
      console.error(`${path} has no places, so find_place asks Photon. Rebuild it with bun run build:streets.`);
      index.close();
      index = null;
    }
    return index;
  };

  const find = (db: DatabaseSync, terms: readonly string[], limit: number): GeocodedPlace[] => {
    if (terms.length === 0) return [];
    // Every word must match, and the last one may be half typed.
    const match = `(${terms.map((term, i) => `"${term}"${i === terms.length - 1 ? '*' : ''}`).join(' ')})`;
    const query = (where: string, order: string) =>
      db
        .prepare(`SELECT name, street, housenumber, lat, lon FROM places WHERE places MATCH ? ORDER BY ${order} LIMIT ?`)
        .all(where, limit * 5) as PlaceRecord[];
    const byName = () => query(`name_words : ${match}`, 'bm25(places), rowid');
    const byAddress = () => query(`address_words : ${match}`, 'rowid');
    // A query that starts with a number is an address; anything else is a name first.
    const tiers = /^\d/.test(terms[0]!) ? [byAddress, byName] : [byName, byAddress];
    const rows = [...tiers.flatMap((tier) => tier()), ...query(match, 'bm25(places), rowid')];

    const places: GeocodedPlace[] = [];
    const seen = new Set<string>();
    for (const place of rows.map(toGeocoded)) {
      const key = `${normalizeText(place.name)}|${normalizeText(place.address ?? '')}`;
      if (seen.has(key)) continue;
      seen.add(key);
      places.push(place);
      if (places.length >= limit) break;
    }
    return places;
  };

  return {
    async search(query, options) {
      const opened = open();
      if (opened) {
        const terms = words(query);
        const found = find(opened, terms, options.limit);
        if (found.length > 0) return found;
        // OpenStreetMap keeps the city out of a street address, as in "110 Laurier Ave W, Ottawa".
        const withoutArea = terms.filter((term) => !AREA_WORDS.has(term));
        const retried = withoutArea.length < terms.length ? find(opened, withoutArea, options.limit) : [];
        if (retried.length > 0) return retried;
      }
      return fallback.search(query, options);
    },
  };
}
