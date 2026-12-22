import type { ExpressionSpecification, GeoJSONSource, Map as MapLibre, MapGeoJSONFeature } from 'maplibre-gl';
import { CYCLE_MARK_SIZE, paintCycleMark } from '../park-and-cycle-mark.ts';
import { BUS_BLUE } from '../route-colour.ts';
import type { Theme } from '../theme.ts';

/** The layers drawn over the base map. Everything that changes goes through `setFeatures`. */

const INK = '#0D0D0D';
const ORANGE = '#D95F18';

export const OVERLAY_PALETTE: Record<Theme, { ink: string; surface: string; casing: string; bike: string }> = {
  light: { ink: '#0D0D0D', surface: '#FFFFFF', casing: '#FFFFFF', bike: '#0F766E' },
  dark: { ink: '#F5F5F5', surface: '#161616', casing: '#0A0A0A', bike: '#2DD4BF' },
};
const BUS_RED = '#E31C23';
const BUS_WHITE = '#F4F6F8';
const BUS_GREY = '#5B6673';
const BUS_GLASS = '#A9B8C2';
const BUS_BUMPER = '#2C3034';
const STO_BLUE = '#163A95';
const STO_TEAL = '#1D8BC0';
const STO_GREEN = '#92C83E';

/** From here in there is room for route numbers on all the city's buses. Farther out they are dots, or with smooth movement not drawn. */
export const CITY_BUSES_ZOOM = 12.5;
const PIXEL_RATIO = 2;

export type Position = [longitude: number, latitude: number];
export type Feature = {
  type: 'Feature';
  geometry: { type: 'Point'; coordinates: Position } | { type: 'LineString'; coordinates: Position[] };
  properties: Record<string, string | number | boolean>;
};

const SOURCES = ['legs', 'badges', 'stops', 'lots', 'park-and-cycle', 'events', 'buses', 'inspected', 'ends', 'own-buses'] as const;
export type SourceName = (typeof SOURCES)[number];

export function busBody(tripId: string): 'sto-bus-body' | 'bus-body' {
  return tripId.includes(':sto:') ? 'sto-bus-body' : 'bus-body';
}

export function point(coordinates: Position, properties: Feature['properties'] = {}): Feature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates }, properties };
}

export function setFeatures(map: MapLibre, source: SourceName, features: Feature[]) {
  map.getSource<GeoJSONSource>(source)?.setData({ type: 'FeatureCollection', features });
}

export function addOverlay(map: MapLibre, theme: Theme = 'light') {
  const palette = OVERLAY_PALETTE[theme];
  addImage(map, 'event', 22, (draw, size) => diamond(draw, size, ORANGE, palette.surface, 1.5));
  addImage(map, 'event-outlined', 22, (draw, size) => diamond(draw, size, palette.surface, ORANGE, 2.5));
  addImage(map, 'event-on-route', 32, (draw, size) => diamond(draw, size, ORANGE, palette.ink, 2.5));
  addImage(map, 'lot', 20, (draw, size) => {
    draw.fillStyle = palette.ink;
    draw.strokeStyle = palette.surface;
    draw.lineWidth = 1.5;
    draw.beginPath();
    draw.roundRect(1, 1, size - 2, size - 2, 3);
    draw.fill();
    draw.stroke();
    letter(draw, size, 'P', '700 13px sans-serif', palette.surface);
  });
  addImage(map, 'park-and-cycle', CYCLE_MARK_SIZE, (draw) => paintCycleMark(draw, { fill: palette.bike, edge: palette.surface, bicycle: palette.surface }));
  addImage(map, 'park-and-cycle-outlined', CYCLE_MARK_SIZE, (draw) => paintCycleMark(draw, { fill: palette.surface, edge: palette.bike, bicycle: palette.bike }));
  addImage(map, 'start', 22, (draw, size) => disc(draw, size, palette.surface, palette.ink, 5));
  addImage(map, 'end', 22, (draw, size) => disc(draw, size, palette.ink, palette.surface, 2.5));
  addImage(
    map,
    'bus-body',
    28,
    (draw) => {
      draw.scale(28 / 40, 56 / 80);
      bus(draw);
    },
    56,
  );
  addImage(
    map,
    'sto-bus-body',
    28,
    (draw) => {
      draw.scale(28 / 40, 56 / 80);
      stoBus(draw);
    },
    56,
  );

  // The arrow sits at the top of an image that is as tall again as the bus, and the bus is at its centre. Both turn about that centre, so the arrow stays ahead of the nose.
  addImage(map, 'bus-arrow', 32, (draw) => arrowHead(draw, 16, 1, 15, 8, palette.ink, palette.casing), 96);
  addImage(map, 'dot-arrow', 20, (draw) => arrowHead(draw, 10, 3, 14, 6, palette.ink, palette.casing), 44);

  for (const source of SOURCES) map.addSource(source, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  map.addLayer({ id: 'lots', type: 'symbol', source: 'lots', layout: { 'icon-image': 'lot', 'icon-allow-overlap': true } });
  map.addLayer({ id: 'park-and-cycle', type: 'symbol', source: 'park-and-cycle', layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true } });
  map.addLayer({
    id: 'ride-casing',
    type: 'line',
    source: 'legs',
    filter: ['==', ['get', 'kind'], 'ride'],
    layout: round,
    paint: { 'line-color': palette.casing, 'line-width': 10 },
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
    id: 'drives',
    type: 'line',
    source: 'legs',
    filter: ['==', ['get', 'kind'], 'drive'],
    layout: round,
    paint: { 'line-color': palette.ink, 'line-width': 3, 'line-opacity': 0.6, 'line-dasharray': [2, 2] },
  });
  map.addLayer({
    id: 'walks',
    type: 'line',
    source: 'legs',
    filter: ['==', ['get', 'kind'], 'walk'],
    layout: round,
    paint: { 'line-color': palette.ink, 'line-width': 5, 'line-dasharray': [0.01, 1.8] },
  });
  map.addLayer({
    id: 'bikes',
    type: 'line',
    source: 'legs',
    filter: ['==', ['get', 'kind'], 'bike'],
    layout: round,
    paint: { 'line-color': palette.bike, 'line-width': 5, 'line-dasharray': [2.5, 1.5] },
  });
  map.addLayer({
    id: 'stops',
    type: 'circle',
    source: 'stops',
    paint: { 'circle-radius': 5, 'circle-color': palette.surface, 'circle-stroke-color': palette.ink, 'circle-stroke-width': 2.5 },
  });
  map.addLayer({
    id: 'events',
    type: 'symbol',
    source: 'events',
    layout: { 'icon-image': ['get', 'icon'], 'icon-size': ['get', 'size'], 'icon-allow-overlap': true, 'symbol-sort-key': ['get', 'rank'] },
  });
  addStuckRings(map, 'buses', ['step', ['zoom'], 9, CITY_BUSES_ZOOM, 28], palette.casing);
  map.addLayer({
    id: 'bus-dots',
    type: 'circle',
    source: 'buses',
    maxzoom: CITY_BUSES_ZOOM,
    paint: {
      'circle-radius': 4,
      'circle-color': ['case', ['==', ['get', 'body'], 'sto-bus-body'], STO_BLUE, BUS_BLUE],
      'circle-stroke-color': ['case', ['==', ['get', 'body'], 'sto-bus-body'], STO_GREEN, palette.casing],
      'circle-stroke-width': ['case', ['==', ['get', 'body'], 'sto-bus-body'], 1.5, 1],
    },
  });
  map.addLayer({
    id: 'bus-dot-arrows',
    type: 'symbol',
    source: 'buses',
    maxzoom: CITY_BUSES_ZOOM,
    filter: ['has', 'bearing'],
    layout: { 'icon-image': 'dot-arrow', 'icon-rotate': ['get', 'bearing'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  });
  addBuses(map, 'buses', CITY_BUSES_ZOOM);
  map.addLayer({
    id: 'inspected',
    type: 'circle',
    source: 'inspected',
    paint: { 'circle-radius': 20, 'circle-opacity': 0, 'circle-stroke-color': palette.ink, 'circle-stroke-width': 3 },
  });
  map.addLayer({ id: 'ends', type: 'symbol', source: 'ends', layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true } });
  map.addLayer({ id: 'badges', type: 'symbol', source: 'badges', layout: { 'icon-image': ['get', 'icon'] } });
  addStuckRings(map, 'own-buses', 32, palette.casing);
  addBuses(map, 'own-buses');
}

/** Whether city buses are drawn, as dots, while the map is too far out for the full picture of each. */
export function showFarBuses(map: MapLibre, show: boolean) {
  // A new theme's style has no layers until it loads, and MapLibre throws on changing one before then.
  if (!map.getLayer('bus-dots')) return;
  for (const id of ['bus-dots', 'bus-dot-arrows']) map.setLayoutProperty(id, 'visibility', show ? 'visible' : 'none');
  for (const id of ['buses-stuck-casing', 'buses-stuck']) map.setLayerZoomRange(id, show ? 0 : CITY_BUSES_ZOOM, 24);
}

function addStuckRings(map: MapLibre, source: 'buses' | 'own-buses', radius: number | ExpressionSpecification, casing: string) {
  const ring = (id: string, colour: string, width: number) =>
    map.addLayer({
      id,
      type: 'circle',
      source,
      filter: ['==', ['get', 'stuck'], true],
      paint: { 'circle-radius': radius, 'circle-opacity': 0, 'circle-stroke-color': colour, 'circle-stroke-width': width },
    });
  ring(`${source}-stuck-casing`, casing, 7);
  ring(`${source}-stuck`, ORANGE, 3.5);
}

/** The layer that takes clicks has the name of its source. The bus picture points the way the bus is going, an arrow ahead of it says so when the feed gave a bearing, and the route number sits on top. */
function addBuses(map: MapLibre, source: 'buses' | 'own-buses', minzoom = 0) {
  map.addLayer({
    id: `${source}-bodies`,
    type: 'symbol',
    source,
    minzoom,
    layout: {
      'icon-image': ['coalesce', ['get', 'body'], 'bus-body'],
      'icon-size': ['get', 'scale'],
      'icon-rotate': ['coalesce', ['get', 'bearing'], 0],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  });
  map.addLayer({
    id: `${source}-arrows`,
    type: 'symbol',
    source,
    minzoom,
    filter: ['has', 'bearing'],
    layout: {
      'icon-image': 'bus-arrow',
      'icon-size': ['get', 'scale'],
      'icon-rotate': ['get', 'bearing'],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    },
  });
  map.addLayer({ id: source, type: 'symbol', source, minzoom, layout: { 'icon-image': ['get', 'icon'], 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
}

/** Draws a bus's route number on a small pill, and returns the image's name. The bus picture itself is a separate layer, so it can turn. */
export function busImage(map: MapLibre, route: string, own: boolean, fontFamily: string, theme: Theme = 'light'): string {
  const palette = OVERLAY_PALETTE[theme];
  const name = `${own ? 'own ' : ''}${theme} bus ${route}`;
  const width = Math.max(22, route.length * 8 + 10);
  addImage(map, name, width, (draw) => {
    draw.fillStyle = BUS_BLUE;
    draw.strokeStyle = own ? palette.ink : palette.casing;
    draw.lineWidth = own ? 2 : 1.5;
    draw.beginPath();
    draw.roundRect(1, 1, width - 2, 16, 4);
    draw.fill();
    draw.stroke();
    draw.translate(width / 2 - 9, 0);
    letter(draw, 18, route, `700 11px ${fontFamily}`, '#fff');
  }, 18);
  return name;
}

/** Draws a route number the way the time ruler shows it, and returns the image's name. */
export function badgeImage(map: MapLibre, route: string, colour: string, fontFamily: string, theme: Theme = 'light'): string {
  const palette = OVERLAY_PALETTE[theme];
  const name = `${theme} badge ${colour} ${route}`;
  const width = Math.max(24, route.length * 9 + 12);
  addImage(map, name, width, (draw) => {
    draw.fillStyle = colour;
    draw.strokeStyle = palette.casing;
    draw.lineWidth = 2;
    draw.beginPath();
    draw.roundRect(1, 1, width - 2, 20, 3);
    draw.fill();
    draw.stroke();
    draw.translate(width / 2 - 11, 0);
    letter(draw, 22, route, `700 14px ${fontFamily}`, '#fff');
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

/** Top-down OC Transpo bus in a 40x80 space, nose pointing up. */
function bus(draw: CanvasRenderingContext2D) {
  const body = () => {
    draw.beginPath();
    draw.roundRect(7, 4, 26, 72, 9);
  };
  const pane = (x: number, y: number) => {
    draw.beginPath();
    draw.roundRect(x, y, 2.7, 7, 0.4);
    draw.fill();
  };
  body();
  draw.fillStyle = BUS_WHITE;
  draw.fill();
  draw.save();
  body();
  draw.clip();
  draw.fillStyle = BUS_RED;
  draw.beginPath();
  draw.moveTo(7, 22);
  draw.lineTo(7, 13);
  draw.arcTo(7, 4, 20, 4, 9);
  draw.arcTo(33, 4, 33, 13, 9);
  draw.lineTo(33, 22);
  draw.closePath();
  draw.fill();
  draw.beginPath();
  draw.roundRect(11, 8, 18, 12, 3.5);
  draw.fillStyle = BUS_GLASS;
  draw.fill();
  draw.strokeStyle = INK;
  draw.lineWidth = 1.2;
  draw.stroke();
  draw.beginPath();
  draw.roundRect(7, 64, 26, 12, 6);
  draw.fillStyle = BUS_RED;
  draw.fill();
  draw.beginPath();
  draw.roundRect(11, 70, 18, 4, 1);
  draw.fillStyle = BUS_BUMPER;
  draw.fill();
  draw.fillStyle = BUS_GREY;
  draw.beginPath();
  draw.roundRect(11, 26, 3.5, 34, 1);
  draw.fill();
  draw.beginPath();
  draw.roundRect(25.5, 26, 3.5, 34, 1);
  draw.fill();
  draw.fillStyle = BUS_GLASS;
  for (const y of [30, 40, 50]) {
    pane(11.4, y);
    pane(25.9, y);
  }
  draw.fillStyle = BUS_RED;
  draw.beginPath();
  draw.moveTo(20, 62);
  draw.lineTo(23.2, 59.8);
  draw.lineTo(26.4, 62);
  draw.lineTo(25.2, 65.2);
  draw.lineTo(23.2, 64.1);
  draw.lineTo(21.2, 65.2);
  draw.closePath();
  draw.fill();
  draw.restore();
  body();
  draw.strokeStyle = INK;
  draw.lineWidth = 2.2;
  draw.stroke();
}

/** Top-down STO electric bus in a 40x80 space, nose pointing up, matching the blue/teal/lime chevron livery. */
function stoBus(draw: CanvasRenderingContext2D) {
  const body = () => {
    draw.beginPath();
    draw.roundRect(7, 4, 26, 72, 9);
  };
  const pane = (x: number, y: number) => {
    draw.beginPath();
    draw.roundRect(x, y, 2.7, 7, 0.4);
    draw.fill();
  };
  const chevron = (topY: number, band: number, fill: string) => {
    draw.fillStyle = fill;
    draw.beginPath();
    draw.moveTo(20, topY);
    draw.lineTo(33, topY + 13);
    draw.lineTo(33, topY + 13 + band);
    draw.lineTo(20, topY + band);
    draw.lineTo(7, topY + 13 + band);
    draw.lineTo(7, topY + 13);
    draw.closePath();
    draw.fill();
  };
  body();
  draw.fillStyle = BUS_WHITE;
  draw.fill();
  draw.save();
  body();
  draw.clip();
  // Royal blue nose cap, matching the OC Transpo windshield framing.
  draw.fillStyle = STO_BLUE;
  draw.beginPath();
  draw.moveTo(7, 22);
  draw.lineTo(7, 13);
  draw.arcTo(7, 4, 20, 4, 9);
  draw.arcTo(33, 4, 33, 13, 9);
  draw.lineTo(33, 22);
  draw.closePath();
  draw.fill();
  // Forward-pointing lime green, teal, and royal blue chevrons with even white gaps.
  chevron(25, 10, STO_GREEN);
  chevron(38, 10, STO_TEAL);
  draw.fillStyle = STO_BLUE;
  draw.beginPath();
  draw.moveTo(20, 51);
  draw.lineTo(33, 64);
  draw.lineTo(33, 76);
  draw.lineTo(7, 76);
  draw.lineTo(7, 64);
  draw.closePath();
  draw.fill();
  // Windshield and rear bumper.
  draw.beginPath();
  draw.roundRect(11, 8, 18, 12, 3.5);
  draw.fillStyle = BUS_GLASS;
  draw.fill();
  draw.strokeStyle = INK;
  draw.lineWidth = 1.2;
  draw.stroke();
  draw.beginPath();
  draw.roundRect(11, 70, 18, 4, 1);
  draw.fillStyle = BUS_BUMPER;
  draw.fill();
  // Side window frames and glass panes, matching the OC Transpo bus icon.
  draw.fillStyle = BUS_GREY;
  draw.beginPath();
  draw.roundRect(11, 26, 3.5, 34, 1);
  draw.fill();
  draw.beginPath();
  draw.roundRect(25.5, 26, 3.5, 34, 1);
  draw.fill();
  draw.fillStyle = BUS_GLASS;
  for (const y of [30, 40, 50]) {
    pane(11.4, y);
    pane(25.9, y);
  }
  draw.restore();
  body();
  draw.strokeStyle = INK;
  draw.lineWidth = 2.2;
  draw.stroke();
}

/** A triangle with its tip at (x, tipY) and its base at baseY, pointing up. */
function arrowHead(draw: CanvasRenderingContext2D, x: number, tipY: number, baseY: number, halfWidth: number, fill = INK, stroke = '#fff') {
  draw.beginPath();
  draw.moveTo(x, tipY);
  draw.lineTo(x + halfWidth, baseY);
  draw.lineTo(x, baseY - 2.5);
  draw.lineTo(x - halfWidth, baseY);
  draw.closePath();
  draw.fillStyle = fill;
  draw.fill();
  draw.strokeStyle = stroke;
  draw.lineWidth = 1.5;
  draw.lineJoin = 'round';
  draw.stroke();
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

function letter(draw: CanvasRenderingContext2D, size: number, text: string, font: string, fill = '#fff') {
  draw.fillStyle = fill;
  draw.font = font;
  draw.textAlign = 'center';
  draw.textBaseline = 'alphabetic';
  const { actualBoundingBoxAscent: ascent, actualBoundingBoxDescent: descent } = draw.measureText(text);
  draw.fillText(text, size / 2, (size + ascent - descent) / 2);
}

export function nearestHit<T extends Pick<MapGeoJSONFeature, 'geometry'>>(hitsTopmostFirst: readonly T[], click: { x: number; y: number }, project: (position: Position) => { x: number; y: number }): T | undefined {
  const distance = ({ geometry }: T) => {
    if (geometry.type !== 'Point') return Infinity;
    const at = project(geometry.coordinates as Position);
    return Math.hypot(at.x - click.x, at.y - click.y);
  };
  return hitsTopmostFirst.toSorted((a, b) => distance(a) - distance(b))[0];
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
