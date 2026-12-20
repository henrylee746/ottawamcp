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

export function createStreets(graph: StreetGraph): Streets {
  const { lat, lon, edgesFrom, target, metres } = graph;
  const cells = indexEdges(graph);
  const placeOf = (node: number): LatLon => ({ lat: lat[node]!, lon: lon[node]! });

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
      const reached = new Map<number, { metres: number; previous: number | null; start: Joint }>();
      const queue = new MinQueue();
      const offer = (node: number, distance: number, previous: number | null, start: Joint) => {
        if (distance > limitMetres || distance >= (reached.get(node)?.metres ?? Number.POSITIVE_INFINITY)) return;
        reached.set(node, { metres: distance, previous, start });
        queue.push(distance, node);
      };
      for (const start of from) {
        if (start.twoWay) offer(start.a, start.offset + start.toA, null, start);
        offer(start.b, start.offset + start.toB, null, start);
      }
      for (let next = queue.pop(); next; next = queue.pop()) {
        const at = reached.get(next.node)!;
        if (next.key > at.metres) continue;
        for (let edge = edgesFrom[next.node]!; edge < edgesFrom[next.node + 1]!; edge++) {
          offer(target[edge]!, at.metres + metres[edge]!, next.node, at.start);
        }
      }

      type End = { readonly metres: number; readonly start: Joint; readonly via: number | null };
      function endAt(to: Joint): End | null {
        const ends: End[] = [];
        const candidates: readonly (readonly [number, number])[] = to.twoWay ? [[to.a, to.toA], [to.b, to.toB]] : [[to.a, to.toA]];
        for (const [node, rest] of candidates) {
          const at = reached.get(node);
          if (at) ends.push({ metres: at.metres + rest + to.offset, start: at.start, via: node });
        }
        for (const start of from) {
          const along = alongSameEdge(start, to);
          if (along !== null) ends.push({ metres: start.offset + along + to.offset, start, via: null });
        }
        if (ends.length === 0) return null;
        const end = ends.reduce((best, next) => (next.metres < best.metres ? next : best));
        return end.metres <= limitMetres ? end : null;
      }

      return {
        metresTo: (to) => endAt(to)?.metres ?? null,
        pathTo(to) {
          const end = endAt(to);
          if (!end) throw new Error('asked for the way to a place that was not reached');
          const nodes: LatLon[] = [];
          for (let node = end.via; node !== null; node = reached.get(node)!.previous) nodes.push(placeOf(node));
          return [end.start.place, end.start.point, ...nodes.reverse(), to.point, to.place];
        },
      };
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
  private readonly items: { key: number; node: number }[] = [];

  push(key: number, node: number): void {
    const { items } = this;
    let at = items.length;
    while (at > 0) {
      const parent = (at - 1) >> 1;
      if (items[parent]!.key <= key) break;
      items[at] = items[parent]!;
      at = parent;
    }
    items[at] = { key, node };
  }

  pop(): { key: number; node: number } | undefined {
    const { items } = this;
    const top = items[0];
    const last = items.pop();
    if (!last || items.length === 0) return top;
    let at = 0;
    for (;;) {
      let child = 2 * at + 1;
      if (child >= items.length) break;
      if (child + 1 < items.length && items[child + 1]!.key < items[child]!.key) child++;
      if (items[child]!.key >= last.key) break;
      items[at] = items[child]!;
      at = child;
    }
    items[at] = last;
    return top;
  }
}
