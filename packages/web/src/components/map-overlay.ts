import type { GeoJSONSource, Map as MapLibre } from 'maplibre-gl';
import { BUS_BLUE } from '../route-colour.ts';

/** The layers drawn over the base map. Everything that changes goes through `setFeatures`. */

const INK = '#14263A';
const ORANGE = '#F26B1D';
/** Closer than this there is room for route numbers on all the buses in the city. */
const BUS_NUMBERS_ZOOM = 12.5;
const PIXEL_RATIO = 2;

export type Position = [longitude: number, latitude: number];
export type Feature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: Position } | { type: 'LineString'; coordinates: Position[] };
  properties: Record<string, string | number | boolean>;
};

const SOURCES = ['legs', 'badges', 'stops', 'lots', 'events', 'buses', 'inspected', 'ends', 'trip-buses'] as const;
export type SourceName = (typeof SOURCES)[number];

export function point(coordinates: Position, properties: Feature['properties'] = {}): Feature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates }, properties };
}

export function setFeatures(map: MapLibre, source: SourceName, features: Feature[]) {
  map.getSource<GeoJSONSource>(source)?.setData({ type: 'FeatureCollection', features });
}

export function addOverlay(map: MapLibre) {
  addImage(map, 'event', 22, (draw, size) => diamond(draw, size, ORANGE, '#fff', 1.5));
  addImage(map, 'event-outlined', 22, (draw, size) => diamond(draw, size, '#fff', ORANGE, 2.5));
  addImage(map, 'event-on-route', 32, (draw, size) => diamond(draw, size, ORANGE, INK, 2.5));
  addImage(map, 'lot', 20, (draw, size) => {
    draw.fillStyle = INK;
    draw.strokeStyle = '#fff';
    draw.lineWidth = 1.5;
    draw.beginPath();
    draw.roundRect(1, 1, size - 2, size - 2, 3);
    draw.fill();
    draw.stroke();
    letter(draw, size, 'P', '700 13px sans-serif');
  });
  addImage(map, 'start', 22, (draw, size) => disc(draw, size, '#fff', INK, 5));
  addImage(map, 'end', 22, (draw, size) => disc(draw, size, INK, '#fff', 2.5));

  addImage(map, 'bus-heading', 12, (draw, size) => arrow(draw, size, BUS_BLUE, '#fff'));
  addImage(map, 'trip-bus-heading', 14, (draw, size) => arrow(draw, size, INK, '#fff'));

  for (const source of SOURCES) map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  map.addLayer({ id: 'lots', type: 'symbol', source: 'lots', layout: { 'icon-image': 'lot', 'icon-allow-overlap': true } });
  map.addLayer({
    id: 'ride-casing',
    type: 'line',
    source: 'legs',
    filter: ['==', ['get', 'kind'], 'ride'],
    layout: round,
    paint: { 'line-color': '#fff', 'line-width': 10 },
  });
  map.addLayer({
    id: 'rides',
    type: 'line',
    source: 'legs',
    filter: ['==', ['get', 'kind'], 'ride'],
    layout: round,
    paint: { 'line-color': ['get', 'colour'], 'line-width': 6 },
  });
  map.addLayer({
    id: 'walks',
    type: 'line',
    source: 'legs',
    filter: ['==', ['get', 'kind'], 'walk'],
    layout: round,
    paint: { 'line-color': INK, 'line-width': 5, 'line-dasharray': [0.01, 1.8] },
  });
  map.addLayer({
    id: 'stops',
    type: 'circle',
    source: 'stops',
    paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': INK, 'circle-stroke-width': 2.5 },
  });
  map.addLayer({
    id: 'events',
    type: 'symbol',
    source: 'events',
    layout: { 'icon-image': ['get', 'icon'], 'icon-size': ['get', 'size'], 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'rank'] },
  });
  map.addLayer({
    id: 'bus-dots',
    type: 'circle',
    source: 'buses',
    maxzoom: BUS_NUMBERS_ZOOM,
    paint: { 'circle-radius': 4, 'circle-color': BUS_BLUE, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1 },
  });
  addBuses(map, 'buses', 'bus-heading', 17, BUS_NUMBERS_ZOOM);
  map.addLayer({
    id: 'inspected',
    type: 'circle',
    source: 'inspected',
    paint: { 'circle-radius': 20, 'circle-opacity': 0, 'circle-stroke-color': INK, 'circle-stroke-width': 3 },
  });
  map.addLayer({ id: 'ends', type: 'symbol', source: 'ends', layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true } });
  map.addLayer({ id: 'badges', type: 'symbol', source: 'badges', layout: { 'icon-image': ['get', 'icon'] } });
  addBuses(map, 'trip-buses', 'trip-bus-heading', 21);
}

/** The layer that takes clicks has the name of its source. The arrow outside the disc points the way the bus is going. */
function addBuses(map: MapLibre, source: 'buses' | 'trip-buses', arrowImage: string, reach: number, minzoom = 0) {
  map.addLayer({
    id: `${source}-headings`,
    type: 'symbol',
    source,
    minzoom,
    filter: ['has', 'bearing'],
    layout: {
      'icon-image': arrowImage,
      'icon-offset': [0, -reach],
      'icon-rotate': ['get', 'bearing'],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  });
  map.addLayer({ id: source, type: 'symbol', source, minzoom, layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
}

/** Draws a bus as a disc with its route number, and returns the image's name. Route badges are square, so the two differ. */
export function busImage(map: MapLibre, route: string, own: boolean, fontFamily: string): string {
  const name = `${own ? 'trip-' : ''}bus ${route}`;
  const size = own ? 34 : 28;
  addImage(map, name, size, (draw) => {
    disc(draw, size, BUS_BLUE, own ? INK : '#fff', own ? 3 : 1.5);
    letter(draw, size, route, `700 ${own ? 14 : 12}px ${fontFamily}`);
  });
  return name;
}

/** Draws a route number the way the time ruler shows it, and returns the image's name. */
export function badgeImage(map: MapLibre, route: string, colour: string, fontFamily: string): string {
  const name = `badge ${colour} ${route}`;
  const width = Math.max(24, route.length * 9 + 12);
  addImage(map, name, width, (draw) => {
    draw.fillStyle = colour;
    draw.strokeStyle = '#fff';
    draw.lineWidth = 2;
    draw.beginPath();
    draw.roundRect(1, 1, width - 2, 20, 3);
    draw.fill();
    draw.stroke();
    draw.translate(width / 2 - 11, 0);
    letter(draw, 22, route, `700 14px ${fontFamily}`);
  }, 22);
  return name;
}

function addImage(map: MapLibre, name: string, width: number, paint: (draw: CanvasRenderingContext2D, size: number) => void, height = width) {
  if (map.hasImage(name)) return;
  const canvas = document.createElement('canvas');
  canvas.width = width * PIXEL_RATIO;
  canvas.height = height * PIXEL_RATIO;
  const draw = canvas.getContext('2d');
  if (!draw) return;
  draw.scale(PIXEL_RATIO, PIXEL_RATIO);
  paint(draw, width);
  map.addImage(name, draw.getImageData(0, 0, canvas.width, canvas.height), { pixelRatio: PIXEL_RATIO });
}

function diamond(draw: CanvasRenderingContext2D, size: number, fill: string, stroke: string, lineWidth: number) {
  const middle = size / 2;
  const reach = middle - lineWidth;
  draw.beginPath();
  draw.moveTo(middle, middle - reach);
  draw.lineTo(middle + reach, middle);
  draw.lineTo(middle, middle + reach);
  draw.lineTo(middle - reach, middle);
  draw.closePath();
  draw.fillStyle = fill;
  draw.fill();
  draw.strokeStyle = stroke;
  draw.lineWidth = lineWidth;
  draw.stroke();
}

function arrow(draw: CanvasRenderingContext2D, size: number, fill: string, stroke: string) {
  draw.beginPath();
  draw.moveTo(size / 2, 1.5);
  draw.lineTo(size - 1.5, size - 2);
  draw.lineTo(1.5, size - 2);
  draw.closePath();
  draw.lineJoin = 'round';
  draw.fillStyle = fill;
  draw.strokeStyle = stroke;
  draw.lineWidth = 1.5;
  draw.stroke();
  draw.fill();
}

function disc(draw: CanvasRenderingContext2D, size: number, fill: string, stroke: string, lineWidth: number) {
  draw.beginPath();
  draw.arc(size / 2, size / 2, size / 2 - lineWidth / 2 - 1, 0, 2 * Math.PI);
  draw.fillStyle = fill;
  draw.fill();
  draw.strokeStyle = stroke;
  draw.lineWidth = lineWidth;
  draw.stroke();
}

function letter(draw: CanvasRenderingContext2D, size: number, text: string, font: string) {
  draw.fillStyle = '#fff';
  draw.font = font;
  draw.textAlign = 'center';
  draw.textBaseline = 'alphabetic';
  const { actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = draw.measureText(text);
  draw.fillText(text, size / 2, (size + ascent - descent) / 2);
}

/** The point halfway along a line. */
export function middleOf(line: readonly Position[]): Position {
  const lengths = line.map((position, i) => (i === 0 ? 0 : Math.hypot(position[0] - line[i - 1]![0], position[1] - line[i - 1]![1])));
  let left = lengths.reduce((sum, length) => sum + length, 0) / 2;
  for (const [i, length] of lengths.entries()) {
    if (length >= left && length > 0) {
      const share = left / length;
      const [a, b] = [line[i - 1]!, line[i]!];
      return [a[0] + share * (b[0] - a[0]), a[1] + share * (b[1] - a[1])];
    }
    left -= length;
  }
  return line[0]!;
}
