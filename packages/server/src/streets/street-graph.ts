import { distanceMeters } from '../geo.ts';
import { type OsmWay, readNodes, readWays } from './osm-pbf.ts';

/**
 * Streets and paths a rider can travel. Edges of node `n` are entries
 * `edgesFrom[n]` up to `edgesFrom[n + 1]` of `target` and `metres`. Walking graphs include both directions;
 * bike graphs omit the reverse direction on one-way streets without a contraflow allowance.
 */
export type StreetGraph = {
  readonly lat: Float64Array;
  readonly lon: Float64Array;
  readonly edgesFrom: Int32Array;
  readonly target: Int32Array;
  readonly metres: Float32Array;
};

type Tags = ReadonlyMap<string, string>;

/** A place further than this from every street is off the map. */
export const MAX_JOIN_METRES = 200;

const NEVER_WALKABLE = new Set([
  'motorway', 'motorway_link', 'busway', 'bus_guideway', 'raceway', 'construction', 'proposed', 'abandoned', 'razed', 'rest_area', 'services',
]);
const PEDESTRIAN_ONLY = new Set(['footway', 'steps', 'pedestrian', 'corridor']);
const FORBIDDEN = new Set(['no', 'private', 'use_sidepath']);
const BIKE_FORBIDDEN = new Set(['no', 'private', 'use_sidepath', 'dismount']);
const WELCOME = new Set(['yes', 'designated', 'permissive', 'destination', 'official']);

export function isWalkable(tags: Tags): boolean {
  const foot = tags.get('foot');
  if (foot !== undefined && FORBIDDEN.has(foot)) return false;
  const highway = tags.get('highway');
  const platform = tags.get('railway') === 'platform' || tags.get('public_transport') === 'platform';
  if (highway === undefined && !platform) return false;
  if (foot !== undefined && WELCOME.has(foot)) return highway !== 'construction' && highway !== 'proposed';
  if (highway !== undefined && NEVER_WALKABLE.has(highway)) return false;
  return !FORBIDDEN.has(tags.get('access') ?? '') && tags.get('motorroad') !== 'yes';
}

export function isCyclable(tags: Tags): boolean {
  const bicycle = tags.get('bicycle');
  if (bicycle !== undefined && BIKE_FORBIDDEN.has(bicycle)) return false;
  const highway = tags.get('highway');
  if (highway === undefined) return false;
  if (highway === 'construction' || highway === 'proposed') return false;
  if (bicycle !== undefined && WELCOME.has(bicycle)) return true;
  if (NEVER_WALKABLE.has(highway) || PEDESTRIAN_ONLY.has(highway)) return false;
  return !FORBIDDEN.has(tags.get('access') ?? '') && tags.get('motorroad') !== 'yes';
}

const CONTRAFLOW = new Set(['opposite', 'opposite_lane', 'opposite_track', 'opposite_share_busway']);

/** Returns 1 for forward-only, -1 for reverse-only, or 0 for two-way cycling. */
export function bikeOneWay(tags: Tags): -1 | 0 | 1 {
  const bikeDir = tags.get('oneway:bicycle');
  if (bikeDir === 'no' || bikeDir === 'false' || bikeDir === '0') return 0;
  for (const key of ['cycleway', 'cycleway:left', 'cycleway:right', 'cycleway:both']) {
    if (CONTRAFLOW.has(tags.get(key) ?? '')) return 0;
  }
  if (bikeDir === 'yes' || bikeDir === 'true' || bikeDir === '1') return 1;
  if (bikeDir === '-1' || bikeDir === 'reverse') return -1;
  const oneway = tags.get('oneway');
  if (oneway === 'yes' || oneway === 'true' || oneway === '1') return 1;
  if (oneway === '-1' || oneway === 'reverse') return -1;
  if (oneway === 'no' || oneway === 'false' || oneway === '0') return 0;
  const junction = tags.get('junction');
  if (junction === 'roundabout' || junction === 'circular') return 1;
  return 0;
}

export function readStreetGraph(osmFile: Uint8Array): StreetGraph {
  return readGraph(osmFile, isWalkable, () => 0);
}

export function readBikeGraph(osmFile: Uint8Array): StreetGraph {
  return readGraph(osmFile, isCyclable, bikeOneWay);
}

function readGraph(osmFile: Uint8Array, keep: (tags: Tags) => boolean, direction: (tags: Tags) => -1 | 0 | 1): StreetGraph {
  const ways = [...readWays(osmFile, keep)];
  const wanted = new Set(ways.flatMap((way) => way.nodes));
  const places = new Map<number, readonly [lat: number, lon: number]>();
  readNodes(osmFile, (id, lat, lon) => void (wanted.has(id) && places.set(id, [lat, lon])));
  return buildStreetGraph(ways, places, direction);
}

export function buildStreetGraph(
  ways: Iterable<Pick<OsmWay, 'nodes'> & { readonly tags?: Tags }>,
  places: ReadonlyMap<number, readonly [lat: number, lon: number]>,
  direction: (tags: Tags) => -1 | 0 | 1 = () => 0,
): StreetGraph {
  const neighbours = new Map<number, Set<number>>();
  const undirected = new Map<number, Set<number>>();
  const add = (map: Map<number, Set<number>>, from: number, to: number) => {
    let known = map.get(from);
    if (!known) map.set(from, (known = new Set()));
    known.add(to);
  };
  for (const { nodes, tags } of ways) {
    const dir = tags ? direction(tags) : 0;
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1]!;
      const b = nodes[i]!;
      // The extract cuts ways at its border, which leaves nodes without a place.
      if (a === b || !places.has(a) || !places.has(b)) continue;
      if (dir >= 0) add(neighbours, a, b);
      if (dir <= 0) add(neighbours, b, a);
      add(undirected, a, b);
      add(undirected, b, a);
    }
  }

  const kept = keptNodes(undirected, places);
  const indexOf = new Map(kept.map((node, index) => [node, index]));
  const lat = Float64Array.from(kept, (node) => places.get(node)![0]);
  const lon = Float64Array.from(kept, (node) => places.get(node)![1]);
  const edgesFrom = new Int32Array(kept.length + 1);
  for (const [i, node] of kept.entries()) edgesFrom[i + 1] = edgesFrom[i]! + (neighbours.get(node)?.size ?? 0);
  const target = new Int32Array(edgesFrom[kept.length]!);
  const metres = new Float32Array(target.length);
  let edge = 0;
  for (const [i, node] of kept.entries()) {
    for (const neighbour of neighbours.get(node) ?? []) {
      const j = indexOf.get(neighbour)!;
      target[edge] = j;
      metres[edge++] = distanceMeters({ lat: lat[i]!, lon: lon[i]! }, { lat: lat[j]!, lon: lon[j]! });
    }
  }
  return { lat, lon, edgesFrom, target, metres };
}

type Box = { readonly south: number; readonly north: number; readonly west: number; readonly east: number };

function keptNodes(
  neighbours: ReadonlyMap<number, ReadonlySet<number>>,
  places: ReadonlyMap<number, readonly [lat: number, lon: number]>,
): number[] {
  const parts = connectedComponents(neighbours);
  let main: number[] = [];
  for (const part of parts) if (part.length > main.length) main = part;
  if (main.length === 0) return [];
  const mainBox = boxOf(main, places);
  const kept = [...main];
  for (const part of parts) {
    if (part === main || oneSegment(part)) continue;
    // A place can snap to any street within MAX_JOIN_METRES, so a nearer component would steal that snap.
    if (gapMetres(mainBox, boxOf(part, places)) <= MAX_JOIN_METRES * 2) continue;
    kept.push(...part);
  }
  return kept;
}

function oneSegment(part: readonly number[]): boolean {
  return part.length === 2;
}

function connectedComponents(neighbours: ReadonlyMap<number, ReadonlySet<number>>): number[][] {
  const seen = new Set<number>();
  const parts: number[][] = [];
  for (const start of neighbours.keys()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const component = [start];
    for (const node of component) {
      for (const next of neighbours.get(node)!) {
        if (seen.has(next)) continue;
        seen.add(next);
        component.push(next);
      }
    }
    parts.push(component);
  }
  return parts;
}

function boxOf(nodes: readonly number[], places: ReadonlyMap<number, readonly [number, number]>): Box {
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const node of nodes) {
    const [lat, lon] = places.get(node)!;
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    west = Math.min(west, lon);
    east = Math.max(east, lon);
  }
  return { south, north, west, east };
}

function gapMetres(a: Box, b: Box): number {
  const lat = closest(a.south, a.north, b.south, b.north);
  const lon = closest(a.west, a.east, b.west, b.east);
  return distanceMeters({ lat: lat.from, lon: lon.from }, { lat: lat.to, lon: lon.to });
}

function closest(aMin: number, aMax: number, bMin: number, bMax: number): { from: number; to: number } {
  if (aMax < bMin) return { from: aMax, to: bMin };
  if (bMax < aMin) return { from: aMin, to: bMax };
  const mid = (Math.max(aMin, bMin) + Math.min(aMax, bMax)) / 2;
  return { from: mid, to: mid };
}
