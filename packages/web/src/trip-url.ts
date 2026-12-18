import type { Language } from './language.ts';

/** Where a trip starts or ends. */
export type Place =
  | { readonly kind: 'stop'; readonly code: string }
  | { readonly kind: 'point'; readonly latitude: number; readonly longitude: number; readonly label?: string | undefined };

/** `at` is Ottawa local time, "2026-12-18T08:00". */
export type When = { readonly kind: 'now' } | { readonly kind: 'depart_at' | 'arrive_by'; readonly at: string };

/** Walk limits a rider can pick besides the planner's own 800 m. */
export const WALK_CHOICES = [400, 1200] as const;
export type WalkChoice = (typeof WALK_CHOICES)[number];

export type Trip = {
  readonly from: Place | null;
  readonly to: Place | null;
  readonly when: When;
  /** The longest walk to or from a stop, or null for the planner's own. */
  readonly walk: WalkChoice | null;
  /** Whether to add an option that drives to a Park & Ride lot first. */
  readonly parkAndRide: boolean;
  /** An `optionKey`. It names the option by its vehicles, so it still fits after the list is refreshed. */
  readonly option: string | null;
};

const MAX_LABEL_LENGTH = 120;

function cleanLabel(label: string | null | undefined): string | undefined {
  const trimmed = label?.trim().slice(0, MAX_LABEL_LENGTH).trim();
  return trimmed ? trimmed : undefined;
}

/** A point the rider picked on the map, to about a metre. */
export function chosenPoint(latitude: number, longitude: number): Place {
  return { kind: 'point', latitude: Number(latitude.toFixed(5)), longitude: Number(longitude.toFixed(5)) };
}

/** A named street address or landmark resolved by search, rounded to about a metre. */
export function namedPoint(latitude: number, longitude: number, label: string | { readonly en?: string; readonly fr?: string }): Place {
  const text = typeof label === 'string' ? label : (label.en ?? label.fr ?? '');
  const clean = cleanLabel(text);
  const roundedLat = Number(latitude.toFixed(5));
  const roundedLon = Number(longitude.toFixed(5));
  return clean ? { kind: 'point', latitude: roundedLat, longitude: roundedLon, label: clean } : { kind: 'point', latitude: roundedLat, longitude: roundedLon };
}

export function pointLabel(place: Place, _language: Language): string | undefined {
  return place.kind === 'point' ? place.label : undefined;
}

export function assignLanguage(trip: Trip, _language: Language): Trip {
  return trip;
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

function readPlace(text: string | null, rawLabel: string | null): Place | null {
  if (text === null) return null;
  if (/^\d{4}$/.test(text)) return { kind: 'stop', code: text };
  const point = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(text);
  if (!point) return null;
  const latitude = Number(point[1]);
  const longitude = Number(point[2]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const label = cleanLabel(rawLabel);
  return label ? { kind: 'point', latitude, longitude, label } : { kind: 'point', latitude, longitude };
}

const isLocalTime = (text: string | null): text is string =>
  text !== null && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}Z`));

export function readTrip(params: { get(name: string): string | null }): Trip {
  const depart = params.get('depart');
  const arrive = params.get('arrive');
  return {
    from: readPlace(params.get('from'), params.get('from_name')),
    to: readPlace(params.get('to'), params.get('to_name')),
    when: isLocalTime(arrive) ? { kind: 'arrive_by', at: arrive } : isLocalTime(depart) ? { kind: 'depart_at', at: depart } : { kind: 'now' },
    walk: WALK_CHOICES.find((choice) => String(choice) === params.get('walk')) ?? null,
    parkAndRide: params.get('park') === '1',
    option: params.get('option'),
  };
}

/** The query string of a trip, with its "?", or "" for an empty trip. */
export function writeTrip({ from, to, when, walk, parkAndRide, option }: Trip): string {
  const entries: string[] = [];
  if (from) {
    entries.push(`from=${writePlace(from)}`);
    if (from.kind === 'point' && from.label) entries.push(`from_name=${encodeURIComponent(from.label)}`);
  }
  if (to) {
    entries.push(`to=${writePlace(to)}`);
    if (to.kind === 'point' && to.label) entries.push(`to_name=${encodeURIComponent(to.label)}`);
  }
  if (when.kind !== 'now') entries.push(`${when.kind === 'depart_at' ? 'depart' : 'arrive'}=${when.at}`);
  if (walk !== null) entries.push(`walk=${walk}`);
  if (parkAndRide) entries.push('park=1');
  if (option) entries.push(`option=${encodeURIComponent(option)}`);
  return entries.length > 0 ? `?${entries.join('&')}` : '';
}

type KeyStop = { stop_code: string | null; name: string };
type KeyLeg = { kind: 'walk' } | { kind: 'ride'; route: string; scheduled_depart: string; from: KeyStop; to: KeyStop };

/** Names an option by its lot and vehicles in the timetable. Live times change with every refresh, and these do not. */
export function optionKey(option: { park_and_ride: { lot_id: number } | null; legs: readonly KeyLeg[] }): string {
  const stop = ({ stop_code: code, name }: KeyStop) => code ?? name;
  const rides = option.legs.flatMap((leg) => (leg.kind === 'ride' ? [`${leg.route}.${leg.scheduled_depart.slice(11, 16)}.${stop(leg.from)}.${stop(leg.to)}`] : []));
  const key = rides.length > 0 ? rides.join('-') : 'walk';
  return option.park_and_ride ? `park${option.park_and_ride.lot_id}-${key}` : key;
}
