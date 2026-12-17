/** Where a trip starts or ends. */
export type Place =
  | { readonly kind: 'stop'; readonly code: string }
  | { readonly kind: 'point'; readonly latitude: number; readonly longitude: number };

/** `at` is Ottawa local time, "2026-12-18T08:00". */
export type When = { readonly kind: 'now' } | { readonly kind: 'depart_at' | 'arrive_by'; readonly at: string };

export type Trip = {
  readonly from: Place | null;
  readonly to: Place | null;
  readonly when: When;
  /** An `optionKey`. It names the option by its times, so it still fits after the list is refreshed. */
  readonly option: string | null;
};

/** A point the rider picked on the map, to about a metre. */
export function chosenPoint(latitude: number, longitude: number): Place {
  return { kind: 'point', latitude: Number(latitude.toFixed(5)), longitude: Number(longitude.toFixed(5)) };
}

/** A point from the device, rounded to about 100 m because it ends up in a URL people share. */
export function devicePoint(latitude: number, longitude: number): Place {
  return { kind: 'point', latitude: Number(latitude.toFixed(3)), longitude: Number(longitude.toFixed(3)) };
}

export function samePlace(a: Place | null, b: Place | null): boolean {
  return a !== null && b !== null && writePlace(a) === writePlace(b);
}

function writePlace(place: Place): string {
  return place.kind === 'stop' ? place.code : `${place.latitude},${place.longitude}`;
}

function readPlace(text: string | null): Place | null {
  if (text === null) return null;
  if (/^\d{4}$/.test(text)) return { kind: 'stop', code: text };
  const point = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(text);
  if (!point) return null;
  const latitude = Number(point[1]);
  const longitude = Number(point[2]);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { kind: 'point', latitude, longitude } : null;
}

const isLocalTime = (text: string | null): text is string =>
  text !== null && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}Z`));

export function readTrip(params: { get(name: string): string | null }): Trip {
  const depart = params.get('depart');
  const arrive = params.get('arrive');
  return {
    from: readPlace(params.get('from')),
    to: readPlace(params.get('to')),
    when: isLocalTime(arrive) ? { kind: 'arrive_by', at: arrive } : isLocalTime(depart) ? { kind: 'depart_at', at: depart } : { kind: 'now' },
    option: params.get('option'),
  };
}

/** The query string of a trip, with its "?", or "" for an empty trip. */
export function writeTrip({ from, to, when, option }: Trip): string {
  const entries: string[] = [];
  if (from) entries.push(`from=${writePlace(from)}`);
  if (to) entries.push(`to=${writePlace(to)}`);
  if (when.kind !== 'now') entries.push(`${when.kind === 'depart_at' ? 'depart' : 'arrive'}=${when.at}`);
  if (option) entries.push(`option=${encodeURIComponent(option)}`);
  return entries.length > 0 ? `?${entries.join('&')}` : '';
}

export function optionKey(option: { leave_at: string; arrive_at: string; transfers: number; legs: readonly { kind: string }[] }): string {
  // Walking can start at any time, so its times change with every refresh.
  if (option.legs.every((leg) => leg.kind === 'walk')) return 'walk';
  return `${option.leave_at.slice(11, 16)}-${option.arrive_at.slice(11, 16)}-${option.transfers}`;
}
