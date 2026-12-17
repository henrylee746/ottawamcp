import { distanceMeters } from '../geo.ts';
import { type OsmWay, readNodes, readWays } from './osm-pbf.ts';

/**
 * Every street and path a rider can walk, as one connected graph. Edges of node `n` are entries
 * `edgesFrom[n]` up to `edgesFrom[n + 1]` of `target` and `metres`, and each edge is there in both directions.
 */
export type StreetGraph = {
  readonly lat: Float64Array;
  readonly lon: Float64Array;
  readonly edgesFrom: Int32Array;
  readonly target: Int32Array;
  readonly metres: Float32Array;
};

type Tags = ReadonlyMap<string, string>;

const NEVER_WALKABLE = new Set([
  'motorway', 'motorway_link', 'busway', 'bus_guideway', 'raceway', 'construction', 'proposed', 'abandoned', 'razed', 'rest_area', 'services',
]);
const FORBIDDEN = new Set(['no', 'private', 'use_sidepath']);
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

export function readStreetGraph(osmFile: Uint8Array): StreetGraph {
  const ways = [...readWays(osmFile, isWalkable)];
  const wanted = new Set(ways.flatMap((way) => way.nodes));
  const places = new Map<number, readonly [lat: number, lon: number]>();
  readNodes(osmFile, (id, lat, lon) => void (wanted.has(id) && places.set(id, [lat, lon])));
  return buildStreetGraph(ways, places);
}

export function buildStreetGraph(
  ways: Iterable<Pick<OsmWay, 'nodes'>>,
  places: ReadonlyMap<number, readonly [lat: number, lon: number]>,
): StreetGraph {
  const neighbours = new Map<number, Set<number>>();
  const neighboursOf = (node: number) => {
    let known = neighbours.get(node);
    if (!known) neighbours.set(node, (known = new Set()));
    return known;
  };
  for (const { nodes } of ways) {
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1]!;
      const b = nodes[i]!;
      // The extract cuts ways at its border, which leaves nodes without a place.
      if (a === b || !places.has(a) || !places.has(b)) continue;
      neighboursOf(a).add(b);
      neighboursOf(b).add(a);
    }
  }

  const kept = largestConnected(neighbours);
  const indexOf = new Map(kept.map((node, index) => [node, index]));
  const lat = Float64Array.from(kept, (node) => places.get(node)![0]);
  const lon = Float64Array.from(kept, (node) => places.get(node)![1]);
  const edgesFrom = new Int32Array(kept.length + 1);
  for (const [i, node] of kept.entries()) edgesFrom[i + 1] = edgesFrom[i]! + neighbours.get(node)!.size;
  const target = new Int32Array(edgesFrom[kept.length]!);
  const metres = new Float32Array(target.length);
  let edge = 0;
  for (const [i, node] of kept.entries()) {
    for (const neighbour of neighbours.get(node)!) {
      const j = indexOf.get(neighbour)!;
      target[edge] = j;
      metres[edge++] = distanceMeters({ lat: lat[i]!, lon: lon[i]! }, { lat: lat[j]!, lon: lon[j]! });
    }
  }
  return { lat, lon, edgesFrom, target, metres };
}

/** Leaves out islands such as a footpath mapped without its link to the street: a walk starting there would reach nothing. */
function largestConnected(neighbours: ReadonlyMap<number, ReadonlySet<number>>): number[] {
  const seen = new Set<number>();
  let largest: number[] = [];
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
    if (component.length > largest.length) largest = component;
  }
  return largest;
}
