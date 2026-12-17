import type { LatLon } from './geo.ts';

const SCALE = 1e5; // about a metre

/** Google's encoded polyline format with five decimals: a path as a short string. */
export function encodePolyline(path: readonly LatLon[]): string {
  let text = '';
  let previous: readonly [number, number] = [0, 0];
  for (const { lat, lon } of path) {
    const next: readonly [number, number] = [Math.round(lat * SCALE), Math.round(lon * SCALE)];
    text += encodeNumber(next[0] - previous[0]) + encodeNumber(next[1] - previous[1]);
    previous = next;
  }
  return text;
}

function encodeNumber(value: number): string {
  let rest = value < 0 ? ~(value << 1) : value << 1;
  let text = '';
  while (rest >= 0x20) {
    text += String.fromCharCode((0x20 | (rest & 0x1f)) + 63);
    rest >>= 5;
  }
  return text + String.fromCharCode(rest + 63);
}

export function decodePolyline(text: string): LatLon[] {
  const numbers: number[] = [];
  let value = 0;
  let shift = 0;
  for (const char of text) {
    const chunk = char.charCodeAt(0) - 63;
    value |= (chunk & 0x1f) << shift;
    shift += 5;
    if (chunk >= 0x20) continue;
    numbers.push(value & 1 ? ~(value >> 1) : value >> 1);
    value = 0;
    shift = 0;
  }
  const path: LatLon[] = [];
  let lat = 0;
  let lon = 0;
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    lat += numbers[i]!;
    lon += numbers[i + 1]!;
    path.push({ lat: lat / SCALE, lon: lon / SCALE });
  }
  return path;
}
