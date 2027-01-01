import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { readPlaces } from '../places/place-index.ts';
import { readBikeGraph, readStreetGraph } from './street-graph.ts';
import { streetsDbPath, writeStreetGraph } from './streets-file.ts';

/** OpenStreetMap for Ottawa and Gatineau, rebuilt weekly by BBBike. */
const OSM_URL = 'https://download.bbbike.org/osm/bbbike/Ottawa/Ottawa.osm.pbf';

async function download(url: string): Promise<Uint8Array> {
  console.error(`Downloading ${url}`);
  const response = await fetch(url, { signal: AbortSignal.timeout(600_000) });
  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

const rawArgs = process.argv.slice(2);
const { values } = parseArgs({ args: rawArgs[0] === '--' ? rawArgs.slice(1) : rawArgs, options: { pbf: { type: 'string' } } });
const file = values.pbf ? readFileSync(values.pbf) : await download(OSM_URL);
const graph = readStreetGraph(file);
if (graph.lat.length === 0) throw new Error('The OpenStreetMap file has no walkable streets.');
const bikeGraph = readBikeGraph(file);
const places = readPlaces(file);
const path = streetsDbPath();
writeStreetGraph(path, graph, places, bikeGraph);
console.error(
  `Built ${path}: ${graph.lat.length} walk points (${graph.target.length / 2} segments), ` +
    `${bikeGraph.lat.length} bike points (${bikeGraph.target.length} directed edges), ${places.length} places.`,
);
