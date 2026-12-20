import { statSync } from 'node:fs';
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
  ouest: 'w', est: 'e', nord: 'n', sud: 's',
};
const SHORT_KEYS = Object.keys(SHORT_WORDS);
/** A single letter after a housenumber is part of that number, unless it is a direction. */
const DIRECTIONS = new Set(['n', 'e', 's', 'w']);
/** Words people add to an address that OpenStreetMap keeps elsewhere. */
const AREA_WORDS = new Set(['ottawa', 'gatineau', 'ontario', 'on', 'quebec', 'qc', 'canada']);
const UNIT_WORD = 'unit';

/** A building and a point on it share a name and sit within this distance. A second shop 400 m away does not. */
const SAME_PLACE_METRES = 200;

function metresApart(latA: number, lonA: number, latB: number, lonB: number): number {
  const north = (latA - latB) * 111_320;
  const east = (lonA - lonB) * 111_320 * Math.cos((latA * Math.PI) / 180);
  return Math.hypot(north, east);
}

function metres(a: GeocodedPlace, b: GeocodedPlace): number {
  return metresApart(a.latitude, a.longitude, b.latitude, b.longitude);
}

/**
 * OpenStreetMap keeps the city out of a street address, so "110 Laurier Ave W, Ottawa" loses its trailing city.
 * A postal code and a unit are not part of that address either.
 * A name such as "Université d'Ottawa" keeps the city. A city after a comma is the trailing one, not part of the name.
 */
function searchTerms(query: string): string[] {
  const terms = words(dropLocality(query));
  if (!/^\d/.test(terms[0] ?? '')) return terms;
  let end = terms.length;
  while (end > 1 && trailingNoise(terms[end - 1]!, terms[end - 2])) end--;
  return terms.slice(0, end);
}

function dropLocality(query: string): string {
  const parts = query.split(',');
  while (parts.length > 1 && locality(parts[parts.length - 1]!)) parts.pop();
  return parts.join(',');
}

function locality(part: string): boolean {
  const tokens = words(part);
  return tokens.every((word, i) => noise(word) || unitNumber(word, tokens[i - 1]));
}

function trailingNoise(word: string, previous: string | undefined): boolean {
  return noise(word) || unitNumber(word, previous);
}

function noise(word: string): boolean {
  return AREA_WORDS.has(word) || word === UNIT_WORD || postal(word);
}

function unitNumber(word: string, previous: string | undefined): boolean {
  return previous === UNIT_WORD && (/^\d+$/.test(word) || word.length === 1);
}

function postal(word: string): boolean {
  return /^[a-z]\d[a-z]$/.test(word) || /^\d[a-z]\d$/.test(word) || /^[a-z]\d[a-z]\d[a-z]\d$/.test(word);
}

/** Apostrophes are dropped so "McDonald's" and "McDonalds" are the same word. */
function words(text: string): string[] {
  const parts = normalizeText(text)
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '')
    .map(shortWord);
  const terms: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const word = parts[i]!;
    const next = parts[i + 1];
    if (next && /^\d+$/.test(word) && /^[a-z]$/.test(next) && !DIRECTIONS.has(next)) {
      terms.push(word + next);
      i++;
    } else terms.push(word);
  }
  return terms;
}

/**
 * "Ave" is stored as "ave", so a prefix star matches "av". "Street" is stored as "st", and "str" does not prefix that.
 * A unique prefix of one long form becomes the short token when the star cannot see it.
 */
function shortWord(word: string): string {
  const exact = SHORT_WORDS[word];
  if (exact) return exact;
  if (word.length < 2) return word;
  let key: string | undefined;
  for (const candidate of SHORT_KEYS) {
    if (!candidate.startsWith(word)) continue;
    if (key !== undefined) return word;
    key = candidate;
  }
  if (key === undefined) return word;
  const short = SHORT_WORDS[key]!;
  return short.startsWith(word) ? word : short;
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

function knownPositions(
  nodes: readonly number[],
  positions: ReadonlyMap<number, readonly [number, number]>,
): (readonly [number, number])[] {
  return nodes.flatMap((id) => {
    const position = positions.get(id);
    return position ? [position] : [];
  });
}

function wayLength(nodes: readonly number[], positions: ReadonlyMap<number, readonly [number, number]>): number {
  const known = knownPositions(nodes, positions);
  let length = 0;
  for (let i = 1; i < known.length; i++) {
    const [latA, lonA] = known[i - 1]!;
    const [latB, lonB] = known[i]!;
    length += metresApart(latA, lonA, latB, lonB);
  }
  return length;
}

/** The middle node when the way has one. Otherwise the midpoint of a segment that is still there. */
function pointOnWay(
  nodes: readonly number[],
  positions: ReadonlyMap<number, readonly [number, number]>,
): readonly [number, number] | null {
  const known = knownPositions(nodes, positions);
  if (known.length === 0) return null;
  if (known.length === 1) return known[0]!;
  if (known.length === nodes.length && known.length % 2 === 1) return known[known.length >> 1]!;
  const right = known.length >> 1;
  const [latA, lonA] = known[right - 1]!;
  const [latB, lonB] = known[right]!;
  return [(latA + latB) / 2, (lonA + lonB) / 2];
}

/** Every address, named place and named street in an OpenStreetMap extract, inside the Ottawa-Gatineau box. */
export function readPlaces(osmFile: Uint8Array): PlaceRecord[] {
  const found: PlaceRecord[] = [];
  const keep = (record: PlaceRecord) => void (insideOttawaBbox(record.lat, record.lon) && found.push(record));

  const ways: { place: PlaceTags; nodes: readonly number[] }[] = [];
  const streetWays: { place: PlaceTags; nodes: readonly number[] }[] = [];
  for (const way of readWays(osmFile, (tags) => placeOf(tags) !== null)) {
    const place = placeOf(way.tags)!;
    if (way.tags.has('highway') && place.name && !place.housenumber) streetWays.push({ place, nodes: way.nodes });
    else ways.push({ place, nodes: way.nodes });
  }

  const wanted = new Set([...ways, ...streetWays].flatMap((way) => way.nodes));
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
  /** A street is mapped as many ways: keep the longest one of each name. */
  const streets = new Map<string, { place: PlaceTags; nodes: readonly number[]; length: number }>();
  for (const way of streetWays) {
    const key = normalizeText(way.place.name!);
    const length = wayLength(way.nodes, positions);
    if (length > (streets.get(key)?.length ?? -1)) streets.set(key, { place: way.place, nodes: way.nodes, length });
  }
  for (const { place, nodes } of streets.values()) {
    const point = pointOnWay(nodes, positions);
    if (point) keep({ ...place, lat: point[0], lon: point[1], size: 0 });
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
 * it held places, every search fails with `NO_PLACE_INDEX`. The next search opens the file again when it has changed.
 */
export function createLocalPlaceSearch(path: string | undefined): PlaceSearch {
  let cached: { readonly key: string; readonly db: DatabaseSync | null } | undefined;
  const open = (): DatabaseSync | null => {
    if (path === undefined) return null;
    const stat = statSync(path, { throwIfNoEntry: false });
    const key = stat ? `${stat.dev}:${stat.ino}:${stat.mtimeMs}:${stat.size}` : '';
    if (cached?.key === key) return cached.db;
    if (!stat) {
      cached?.db?.close();
      cached = { key, db: null };
      return null;
    }
    const db = new DatabaseSync(path, { readOnly: true });
    let hasPlaces = false;
    try {
      hasPlaces = db.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'places'").get() !== undefined;
    } catch (error) {
      if (db.isOpen) db.close();
      throw error;
    }
    cached?.db?.close();
    if (!hasPlaces) {
      console.error(`${path} has no places, so find_place cannot answer. Rebuild it with bun run build:streets.`);
      db.close();
      cached = { key, db: null };
      return null;
    }
    cached = { key, db };
    return db;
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
