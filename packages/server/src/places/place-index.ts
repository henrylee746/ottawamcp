import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { readNodes, readWays } from '../streets/osm-pbf.ts';
import type { Language } from '../traffic/feeds.ts';
import { ToolError } from '../errors.ts';


export const OTTAWA_BBOX = { minLon: -76.36, minLat: 44.96, maxLon: -75.24, maxLat: 45.54 } as const;

export const NOISY_OSM_VALUES = new Set([
  'bus_stop',
  'platform',
  'stop_position',
  'footway',
  'steps',
  'corridor',
  'cycleway',
  'path',
  'service',
  'track',
]);

export type GeocodedPlace = {
  readonly name: string;
  /** Name shown for English. Null when the place is only an address. */
  readonly nameEn: string | null;
  /** French name from the index. Null when it has none. */
  readonly nameFr: string | null;
  readonly address: string | null;
  readonly latitude: number;
  readonly longitude: number;
};

export type PlaceSearch = {
  search(query: string, options: { language: Language; limit: number }): Promise<readonly GeocodedPlace[]>;
};

export function normalizeText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function insideOttawaBbox(lat: number, lon: number): boolean {
  return (
    lon >= OTTAWA_BBOX.minLon &&
    lon <= OTTAWA_BBOX.maxLon &&
    lat >= OTTAWA_BBOX.minLat &&
    lat <= OTTAWA_BBOX.maxLat
  );
}

export function roundCoord(value: number): number {
  return Number(value.toFixed(5));
}

/** One address or named place from OpenStreetMap. A street is a record with a name and no address. */
export type PlaceRecord = {
  readonly name: string | null;
  /** The French name, shown on the French site. */
  readonly nameFr: string | null;
  /** Other names it is searched by, such as `CHEO` or the English name. */
  readonly aliases: readonly string[];
  readonly street: string | null;
  readonly housenumber: string | null;
  readonly lat: number;
  readonly lon: number;
  /** Area of its bounding box in square degrees, 0 for a point. Breaks ties toward the larger place. */
  readonly size: number;
};

type PlaceTags = Omit<PlaceRecord, 'lat' | 'lon' | 'size'>;

/** Spelled the way Canada Post abbreviates them, so "Ave W" and "Avenue West" match each other. */
const SHORT_WORDS: Readonly<Record<string, string>> = {
  avenue: 'ave', street: 'st', road: 'rd', drive: 'dr', boulevard: 'blvd', crescent: 'cres', court: 'crt',
  place: 'pl', lane: 'ln', parkway: 'pkwy', terrace: 'terr', circle: 'circ', private: 'pvt', highway: 'hwy',
  square: 'sq', west: 'w', east: 'e', north: 'n', south: 's', saint: 'st', sainte: 'ste', boul: 'blvd', chemin: 'ch',
};
/** Words people add to an address that OpenStreetMap keeps elsewhere. */
const AREA_WORDS = new Set(['ottawa', 'gatineau', 'ontario', 'on', 'quebec', 'qc', 'canada']);

const SAME_PLACE_METRES = 500;

function metres(a: GeocodedPlace, b: GeocodedPlace): number {
  const north = (a.latitude - b.latitude) * 111_320;
  const east = (a.longitude - b.longitude) * 111_320 * Math.cos((a.latitude * Math.PI) / 180);
  return Math.hypot(north, east);
}

/**
 * OpenStreetMap keeps the city out of a street address, so "110 Laurier Ave W, Ottawa" loses its trailing city.
 * Only an address does: in a name such as "Université d'Ottawa" the city is part of what was asked.
 */
function searchTerms(query: string): string[] {
  const terms = words(query);
  if (!/^\d/.test(terms[0] ?? '')) return terms;
  let end = terms.length;
  while (end > 1 && AREA_WORDS.has(terms[end - 1]!)) end--;
  return terms.slice(0, end);
}

function words(text: string): string[] {
  return normalizeText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
    .map((word) => SHORT_WORDS[word] ?? word);
}

const ALIAS_KEYS = ['name:en', 'alt_name', 'short_name', 'official_name'];

function placeOf(tags: ReadonlyMap<string, string>): PlaceTags | null {
  if (tags.has('public_transport')) return null;
  for (const key of ['highway', 'railway']) {
    const value = tags.get(key);
    if (value !== undefined && NOISY_OSM_VALUES.has(value)) return null;
  }
  const name = tags.get('name')?.trim() || null;
  const housenumber = tags.get('addr:housenumber')?.trim() || null;
  const street = tags.get('addr:street')?.trim() || null;
  const nameFr = (name && tags.get('name:fr')?.trim()) || null;
  const aliases = name
    ? [...new Set(ALIAS_KEYS.flatMap((key) => tags.get(key)?.split(';') ?? []).map((alias) => alias.trim()))].filter((alias) => alias !== '' && alias !== name)
    : [];
  if (housenumber && street) return { name, nameFr, aliases, street, housenumber };
  return name ? { name, nameFr, aliases, street: null, housenumber: null } : null;
}

function range(values: readonly number[]): [min: number, max: number] {
  return [Math.min(...values), Math.max(...values)];
}

/** Every address, named place and named street in an OpenStreetMap extract, inside the Ottawa-Gatineau box. */
export function readPlaces(osmFile: Uint8Array): PlaceRecord[] {
  const found: PlaceRecord[] = [];
  const keep = (record: PlaceRecord) => void (insideOttawaBbox(record.lat, record.lon) && found.push(record));

  const ways: { place: PlaceTags; nodes: readonly number[] }[] = [];
  /** A street is mapped as many ways: keep the longest one of each name. */
  const streets = new Map<string, { place: PlaceTags; nodes: readonly number[] }>();
  for (const way of readWays(osmFile, (tags) => placeOf(tags) !== null)) {
    const place = placeOf(way.tags)!;
    if (way.tags.has('highway') && place.name && !place.housenumber) {
      const key = normalizeText(place.name);
      if ((streets.get(key)?.nodes.length ?? 0) < way.nodes.length) streets.set(key, { place, nodes: way.nodes });
    } else {
      ways.push({ place, nodes: way.nodes });
    }
  }

  const wanted = new Set([...ways.flatMap((way) => way.nodes), ...[...streets.values()].map(({ nodes }) => nodes[nodes.length >> 1]!)]);
  const positions = new Map<number, readonly [lat: number, lon: number]>();
  readNodes(osmFile, (id, lat, lon, tags) => {
    if (wanted.has(id)) positions.set(id, [lat, lon]);
    const place = tags.size > 0 ? placeOf(tags) : null;
    if (place) keep({ ...place, lat, lon, size: 0 });
  });

  for (const { place, nodes } of ways) {
    const known = nodes.map((node) => positions.get(node)).filter((position) => position !== undefined);
    if (known.length === 0) continue;
    const [south, north] = range(known.map(([lat]) => lat));
    const [west, east] = range(known.map(([, lon]) => lon));
    keep({ ...place, lat: (south + north) / 2, lon: (west + east) / 2, size: (north - south) * (east - west) });
  }
  for (const { place, nodes } of streets.values()) {
    const middle = positions.get(nodes[nodes.length >> 1]!);
    if (middle) keep({ ...place, lat: middle[0], lon: middle[1], size: 0 });
  }
  // Search breaks ties in this order: an address itself, then the largest thing mapped there, such as the
  // building rather than a shop inside it.
  return found.sort((a, b) => Number(a.name !== null) - Number(b.name !== null) || b.size - a.size);
}

/** Adds the `places` table to a file being written. */
export function writePlaces(db: DatabaseSync, records: Iterable<PlaceRecord>): void {
  db.exec(
    'CREATE VIRTUAL TABLE places USING fts5(name_words, address_words, name UNINDEXED, name_fr UNINDEXED, aliases UNINDEXED, street UNINDEXED, housenumber UNINDEXED, lat UNINDEXED, lon UNINDEXED, size UNINDEXED)',
  );
  const insert = db.prepare('INSERT INTO places VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  db.exec('BEGIN');
  for (const { name, nameFr, aliases, street, housenumber, lat, lon, size } of records) {
    const address = [housenumber, street].filter((part) => part !== null).join(' ');
    const names = [name ?? '', nameFr ?? '', ...aliases];
    insert.run(words(names.join(' ')).join(' '), words(address).join(' '), name, nameFr, aliases.join('\n'), street, housenumber, lat, lon, size);
  }
  db.exec('COMMIT');
}

type PlaceRow = Omit<PlaceRecord, 'nameFr' | 'aliases'> & { readonly name_fr: string | null; readonly aliases: string };

function toGeocoded(record: PlaceRow, language: Language): GeocodedPlace {
  const address = record.housenumber && record.street ? `${record.housenumber} ${record.street}` : null;
  return {
    name: (language === 'fr' && record.name_fr) || record.name || address!,
    nameEn: record.name,
    nameFr: record.name_fr,
    address: record.name ? address : null,
    latitude: roundCoord(record.lat),
    longitude: roundCoord(record.lon),
  };
}

const NO_INDEX = 'Address search needs the street file. Run `bun run build:streets` in the ottawamcp repository, then retry.';

/**
 * Searches the places in the file `bun run build:streets` writes. Until that file exists, or while it is one built before
 * it held places, every search fails with `NO_PLACE_INDEX`.
 */
export function createLocalPlaceSearch(path: string | undefined): PlaceSearch {
  let index: DatabaseSync | null | undefined;
  const open = (): DatabaseSync | null => {
    if (index !== undefined) return index;
    if (path === undefined || !existsSync(path)) return null;
    index = new DatabaseSync(path, { readOnly: true });
    if (index.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'places'").get() === undefined) {
      console.error(`${path} has no places, so find_place cannot answer. Rebuild it with bun run build:streets.`);
      index.close();
      index = null;
    }
    return index;
  };

  const find = (db: DatabaseSync, terms: readonly string[], limit: number, language: Language): GeocodedPlace[] => {
    if (terms.length === 0) return [];
    // Every word must match, and the last one may be half typed.
    const match = `(${terms.map((term, i) => `"${term}"${i === terms.length - 1 ? '*' : ''}`).join(' ')})`;
    const query = (where: string, order: string) =>
      db
        .prepare(`SELECT name, name_fr, aliases, street, housenumber, lat, lon, size FROM places WHERE places MATCH ? ORDER BY ${order} LIMIT ?`)
        .all(where, limit * 5) as PlaceRow[];
    // A place called exactly what was typed comes first, then the larger place: the campus before its library.
    const typed = terms.join(' ');
    const exact = (row: PlaceRow) => [row.name, row.name_fr, ...row.aliases.split('\n')].some((name) => name && words(name).join(' ') === typed);
    const byName = () =>
      query(`name_words : ${match}`, 'bm25(places), rowid')
        .map((row, rank) => ({ row, rank, exact: exact(row) }))
        .sort((a, b) => Number(b.exact) - Number(a.exact) || b.row.size - a.row.size || a.rank - b.rank)
        .map(({ row }) => row);
    const byAddress = () => query(`address_words : ${match}`, 'rowid');
    // A query that starts with a number is an address; anything else is a name first.
    const tiers = /^\d/.test(terms[0]!) ? [byAddress, byName] : [byName, byAddress];
    const rows = [...tiers.flatMap((tier) => tier()), ...query(match, 'bm25(places), rowid')];

    // One place is often mapped twice, as a building and as a point on it. Keep the first of a name nearby.
    const places: GeocodedPlace[] = [];
    for (const place of rows.map((row) => toGeocoded(row, language))) {
      const name = normalizeText(place.name);
      if (places.some((kept) => normalizeText(kept.name) === name && metres(kept, place) < SAME_PLACE_METRES)) continue;
      places.push(place);
      if (places.length >= limit) break;
    }
    return places;
  };

  return {
    async search(query, options) {
      const opened = open();
      if (!opened) throw new ToolError('NO_PLACE_INDEX', NO_INDEX);
      return find(opened, searchTerms(query), options.limit, options.language);
    },
  };
}
