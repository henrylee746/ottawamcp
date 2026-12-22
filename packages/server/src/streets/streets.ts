import { distanceMeters, flatAround, type LatLon } from '../geo.ts';
import { MAX_JOIN_METRES, type StreetGraph } from './street-graph.ts';

/** Where a place joins the streets: a point on the edge from `a` to `b`, `offset` metres from the place. */
export type Joint = {
  readonly a: number;
  readonly b: number;
  readonly toA: number;
  readonly toB: number;
  readonly twoWay: boolean;
  readonly offset: number;
  readonly place: LatLon;
  readonly point: LatLon;
};

/** Walks from one set of starting places, up to the limit they were searched with. */
export type Reach = {
  /** Metres to `to`, or null when it is further than the limit. */
  metresTo(to: Joint): number | null;
  /** The way to `to`, which `metresTo` must have found. */
  pathTo(to: Joint): LatLon[];
};

export type Streets = {
  /** Null when no street is close to `place`, as outside the mapped area. */
  join(place: LatLon): Joint | null;
  walksFrom(from: readonly Joint[], limitMetres: number): Reach;
};

const CELL_DEGREES = 0.003;
const NO_NODE = -1;

export function createStreets(graph: StreetGraph): Streets {
  const { lat, lon, edgesFrom, target, metres } = graph;
  const cells = indexEdges(graph);
  const placeOf = (node: number): LatLon => ({ lat: lat[node]!, lon: lon[node]! });

  // One search at a time lives in these arrays, by node. `holder` is the `Reach` whose search it is.
  const reached = new Float64Array(lat.length).fill(Number.POSITIVE_INFINITY);
  const previous = new Int32Array(lat.length);
  const startOf = new Int32Array(lat.length);
  const touched: number[] = [];
  const queue = new MinQueue();
  let holder: Reach | null = null;

  function search(from: readonly Joint[], limitMetres: number): void {
    for (const node of touched) reached[node] = Number.POSITIVE_INFINITY;
    touched.length = 0;
    const offer = (node: number, distance: number, before: number, start: number) => {
      const known = reached[node]!;
      if (distance > limitMetres || distance >= known) return;
      if (known === Number.POSITIVE_INFINITY) touched.push(node);
      reached[node] = distance;
      previous[node] = before;
      startOf[node] = start;
      queue.push(distance, node);
    };
    for (const [i, start] of from.entries()) {
      if (start.twoWay) offer(start.a, start.offset + start.toA, NO_NODE, i);
      offer(start.b, start.offset + start.toB, NO_NODE, i);
    }
    while (queue.size > 0) {
      const at = queue.topKey();
      const node = queue.pop();
      if (at > reached[node]!) continue;
      const start = startOf[node]!;
      for (let edge = edgesFrom[node]!, end = edgesFrom[node + 1]!; edge < end; edge++) offer(target[edge]!, at + metres[edge]!, node, start);
    }
  }

  return {
    join(place) {
      const flat = flatAround(place);
      let best: { a: number; b: number; edge: number; share: number; distance: number } | null = null;
      for (const [a, edge] of cells.around(place)) {
        const b = target[edge]!;
        const { distance, share } = flat.toSegment(placeOf(a), placeOf(b));
        if (distance <= MAX_JOIN_METRES && (!best || distance < best.distance)) best = { a, b, edge, share, distance };
      }
      if (!best) return null;
      const { a, b, edge, share, distance } = best;
      const length = metres[edge]!;
      const twoWay = hasEdge(graph, b, a);
      const point = { lat: lat[a]! + share * (lat[b]! - lat[a]!), lon: lon[a]! + share * (lon[b]! - lon[a]!) };
      return { a, b, toA: share * length, toB: (1 - share) * length, twoWay, offset: distance, place, point };
    },

    walksFrom(from, limitMetres) {
      type End = { readonly metres: number; readonly start: Joint; readonly via: number };
      /** Every answer goes through here, so none is read from another search. */
      function endAt(to: Joint): End | null {
        if (holder !== reach) {
          search(from, limitMetres);
          holder = reach;
        }
        const ends: End[] = [];
        const candidates: readonly (readonly [number, number])[] = to.twoWay ? [[to.a, to.toA], [to.b, to.toB]] : [[to.a, to.toA]];
        for (const [node, rest] of candidates) {
          const at = reached[node]!;
          if (at < Number.POSITIVE_INFINITY) ends.push({ metres: at + rest + to.offset, start: from[startOf[node]!]!, via: node });
        }
        for (const start of from) {
          const along = alongSameEdge(start, to);
          if (along !== null) ends.push({ metres: start.offset + along + to.offset, start, via: NO_NODE });
        }
        if (ends.length === 0) return null;
        const end = ends.reduce((best, next) => (next.metres < best.metres ? next : best));
        return end.metres <= limitMetres ? end : null;
      }

      const reach: Reach = {
        metresTo: (to) => endAt(to)?.metres ?? null,
        pathTo(to) {
          const end = endAt(to);
          if (!end) throw new Error('asked for the way to a place that was not reached');
          const nodes: LatLon[] = [];
          for (let node = end.via; node !== NO_NODE; node = previous[node]!) nodes.push(placeOf(node));
          return [end.start.place, end.start.point, ...nodes.reverse(), to.point, to.place];
        },
      };
      return reach;
    },
  };
}

function alongSameEdge(from: Joint, to: Joint): number | null {
  if (from.a === to.a && from.b === to.b) {
    if (to.toA >= from.toA) return to.toA - from.toA;
    return from.twoWay ? from.toA - to.toA : null;
  }
  if (from.a === to.b && from.b === to.a) return Math.abs(from.toA - to.toB);
  return null;
}

function hasEdge({ edgesFrom, target }: StreetGraph, from: number, to: number): boolean {
  for (let edge = edgesFrom[from]!; edge < edgesFrom[from + 1]!; edge++) {
    if (target[edge] === to) return true;
  }
  return false;
}

/** Finds the edges near a place without looking at all of them. */
function indexEdges(graph: StreetGraph) {
  const { lat, lon, edgesFrom, target } = graph;
  const cells = new Map<number, number[]>();
  const row = (degrees: number) => Math.floor((degrees + 90) / CELL_DEGREES);
  const column = (degrees: number) => Math.floor((degrees + 180) / CELL_DEGREES);
  const key = (r: number, c: number) => r * 1_000_000 + c;
  for (let a = 0; a < lat.length; a++) {
    for (let edge = edgesFrom[a]!; edge < edgesFrom[a + 1]!; edge++) {
      const b = target[edge]!;
      if (b < a && hasEdge(graph, b, a)) continue;
      for (let r = row(Math.min(lat[a]!, lat[b]!)); r <= row(Math.max(lat[a]!, lat[b]!)); r++) {
        for (let c = column(Math.min(lon[a]!, lon[b]!)); c <= column(Math.max(lon[a]!, lon[b]!)); c++) {
          const cell = cells.get(key(r, c));
          if (cell) cell.push(a, edge);
          else cells.set(key(r, c), [a, edge]);
        }
      }
    }
  }
  return {
    /** Edges as [node it starts at, index]. A cell is wider than `MAX_JOIN_METRES`, so its neighbours are enough. */
    *around(place: LatLon): Generator<[number, number]> {
      for (let r = row(place.lat) - 1; r <= row(place.lat) + 1; r++) {
        for (let c = column(place.lon) - 1; c <= column(place.lon) + 1; c++) {
          const cell = cells.get(key(r, c)) ?? [];
          for (let i = 0; i < cell.length; i += 2) yield [cell[i]!, cell[i + 1]!];
        }
      }
    },
  };
}

/** A binary heap of nodes by distance. */
class MinQueue {
  private readonly keys: number[] = [];
  private readonly nodes: number[] = [];
  size = 0;

  push(key: number, node: number): void {
    const { keys, nodes } = this;
    let at = this.size++;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (keys[parent]! <= key) break;
      keys[at] = keys[parent]!;
      nodes[at] = nodes[parent]!;
      at = parent;
    }
    keys[at] = key;
    nodes[at] = node;
  }

  topKey(): number {
    return this.keys[0]!;
  }

  /** Removes the nearest node. Only for a queue that is not empty. */
  pop(): number {
    const { keys, nodes } = this;
    const top = nodes[0]!;
    const size = --this.size;
    const key = keys[size]!;
    const node = nodes[size]!;
    let at = 0;
    for (;;) {
      let child = 2 * at + 1;
      if (child >= size) break;
      if (child + 1 < size && keys[child + 1]! < keys[child]!) child++;
      if (keys[child]! >= key) break;
      keys[at] = keys[child]!;
      nodes[at] = nodes[child]!;
      at = child;
    }
    keys[at] = key;
    nodes[at] = node;
    return top;
  }
}
