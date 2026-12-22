import type { Language } from './language.ts';

/** Where a trip starts or ends. */
export type Place =
  | { readonly kind: 'stop'; readonly code: string }
  | {
      readonly kind: 'point';
      readonly latitude: number;
      readonly longitude: number;
      /** A name from a link that did not record a language. */
      readonly label?: string | undefined;
      /** Names the place already had. A missing side is not shown on that page. */
      readonly en?: string | undefined;
      readonly fr?: string | undefined;
    };

/** `at` is Ottawa local time, "2026-12-18T08:00". */
export type When = { readonly kind: 'now' } | { readonly kind: 'depart_at' | 'arrive_by'; readonly at: string };

/** Transit modes a rider can restrict a trip to, or null for all modes. */
export const MODE_CHOICES = ['o-train', 'bus'] as const;
export type ModeChoice = (typeof MODE_CHOICES)[number];

/** Kinds of service a rider can leave out, in the order the URL lists them. */
export const EXCLUDE_CHOICES = ['sto', 'school', 'special_event'] as const;
export type ExcludeChoice = (typeof EXCLUDE_CHOICES)[number];

export type Trip = {
  readonly from: Place | null;
  readonly to: Place | null;
  readonly when: When;
  /** A single transit mode to keep, or null for all modes. */
  readonly mode: ModeChoice | null;
  /** Kinds of service left out, each once, in `EXCLUDE_CHOICES` order. */
  readonly exclude: readonly ExcludeChoice[];
  /** Whether to bike to and from stops (and bike-only when close). */
  readonly bike: boolean;
  /** Whether to add an option that drives to a Park & Ride lot first. */
  readonly parkAndRide: boolean;
  /** Whether to add a drive to an NCC Park and Cycle lot and a bike ride from it. */
  readonly driveThenBike: boolean;
  /** An `optionKey`. It names the option by its vehicles, so it still fits after the list is refreshed. */
  readonly option: string | null;
};

const MAX_LABEL_LENGTH = 120;

function readExclude(value: string | null): ExcludeChoice[] {
  const asked = new Set((value ?? '').split(','));
  return EXCLUDE_CHOICES.filter((choice) => asked.has(choice));
}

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
  const roundedLat = Number(latitude.toFixed(5));
  const roundedLon = Number(longitude.toFixed(5));
  const point = { kind: 'point' as const, latitude: roundedLat, longitude: roundedLon };
  if (typeof label === 'string') {
    const clean = cleanLabel(label);
    return clean ? { ...point, label: clean } : point;
  }
  const en = cleanLabel(label.en);
  const fr = cleanLabel(label.fr);
  return { ...point, ...(en && { en }), ...(fr && { fr }) };
}

/** The name this page shows. A name stored for one language stays off the other page. */
export function pointLabel(place: Place, language: Language): string | undefined {
  if (place.kind !== 'point') return undefined;
  if (place.en || place.fr) return language === 'fr' ? place.fr : place.en;
  return place.label;
}

/** A label with no language belongs to the page that is showing it. */
export function assignLanguage(trip: Trip, language: Language): Trip {
  const own = (place: Place | null): Place | null => {
    if (!place || place.kind !== 'point' || place.en || place.fr || !place.label) return place;
    const { latitude, longitude } = place;
    return language === 'fr' ? { kind: 'point', latitude, longitude, fr: place.label } : { kind: 'point', latitude, longitude, en: place.label };
  };
  return { ...trip, from: own(trip.from), to: own(trip.to) };
}

/** The trip behind the home page's example button, Carleton to Parliament, which offers O-Train and bus options. */
export const EXAMPLE_TRIP = { from: { kind: 'stop', code: '3062' }, to: { kind: 'stop', code: '3052' } } as const;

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

type EndName = 'from' | 'to';

/** `from_name` is the English name, or a legacy name when `from_lang` and `from_name_fr` are absent. */
function pointNames(params: { get(name: string): string | null }, end: EndName): { en?: string; fr?: string; label?: string } {
  const name = cleanLabel(params.get(`${end}_name`));
  const french = cleanLabel(params.get(`${end}_name_fr`));
  const lang = params.get(`${end}_lang`);
  if (lang === 'fr') {
    const fr = french ?? name;
    return fr ? { fr } : {};
  }
  if (lang === 'en') return { ...(name && { en: name }), ...(french && { fr: french }) };
  if (name && french) return { en: name, fr: french };
  if (french) return { fr: french };
  if (name) return { label: name };
  return {};
}

function readPlace(params: { get(name: string): string | null }, end: EndName): Place | null {
  const text = params.get(end);
  if (text === null) return null;
  if (/^\d{4}$/.test(text)) return { kind: 'stop', code: text };
  const point = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(text);
  if (!point) return null;
  const latitude = Number(point[1]);
  const longitude = Number(point[2]);
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { kind: 'point', latitude, longitude, ...pointNames(params, end) };
}

function writeNames(end: EndName, place: Place, entries: string[]) {
  if (place.kind !== 'point') return;
  if (place.fr && !place.en) {
    entries.push(`${end}_name_fr=${encodeURIComponent(place.fr)}`);
    entries.push(`${end}_lang=fr`);
    return;
  }
  if (place.en) {
    entries.push(`${end}_name=${encodeURIComponent(place.en)}`);
    if (place.fr) entries.push(`${end}_name_fr=${encodeURIComponent(place.fr)}`);
    else entries.push(`${end}_lang=en`);
    return;
  }
  if (place.label) entries.push(`${end}_name=${encodeURIComponent(place.label)}`);
}

function isLocalTime(text: string | null): text is string {
  if (text === null) return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(text);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    date.getUTCHours() === hour &&
    date.getUTCMinutes() === minute
  );
}

export function readTrip(params: { get(name: string): string | null }): Trip {
  const depart = params.get('depart');
  const arrive = params.get('arrive');
  return {
    from: readPlace(params, 'from'),
    to: readPlace(params, 'to'),
    when: isLocalTime(arrive) ? { kind: 'arrive_by', at: arrive } : isLocalTime(depart) ? { kind: 'depart_at', at: depart } : { kind: 'now' },
    mode: MODE_CHOICES.find((choice) => choice === params.get('mode')) ?? null,
    exclude: readExclude(params.get('exclude')),
    bike: params.get('bike') === '1',
    parkAndRide: params.get('park') === '1',
    driveThenBike: params.get('cycle') === '1',
    option: params.get('option'),
  };
}

/** The query string of a trip, with its "?", or "" for an empty trip. */
export function writeTrip({ from, to, when, mode, exclude, bike, parkAndRide, driveThenBike, option }: Trip): string {
  const entries: string[] = [];
  if (from) {
    entries.push(`from=${writePlace(from)}`);
    writeNames('from', from, entries);
  }
  if (to) {
    entries.push(`to=${writePlace(to)}`);
    writeNames('to', to, entries);
  }
  if (when.kind !== 'now') entries.push(`${when.kind === 'depart_at' ? 'depart' : 'arrive'}=${when.at}`);
  if (mode !== null) entries.push(`mode=${mode}`);
  if (exclude.length > 0) entries.push(`exclude=${EXCLUDE_CHOICES.filter((choice) => exclude.includes(choice)).join(',')}`);
  if (bike) entries.push('bike=1');
  if (parkAndRide) entries.push('park=1');
  if (driveThenBike) entries.push('cycle=1');
  if (option) entries.push(`option=${encodeURIComponent(option)}`);
  return entries.length > 0 ? `?${entries.join('&')}` : '';
}

type KeyStop = { stop_code: string | null; name: string };
type KeyLeg = { kind: 'walk' | 'bike' } | { kind: 'ride'; route: string; scheduled_depart: string; from: KeyStop; to: KeyStop };

/** Names an option by its lot and vehicles in the timetable. Live times change with every refresh, and these do not. */
export function optionKey(option: { park_and_ride: { lot_id: number } | null; legs: readonly KeyLeg[] }): string {
  const stop = ({ stop_code: code, name }: KeyStop) => code ?? name;
  const rides = option.legs.flatMap((leg) => (leg.kind === 'ride' ? [`${leg.route}.${leg.scheduled_depart.slice(11, 16)}.${stop(leg.from)}.${stop(leg.to)}`] : []));
  const direct = option.legs.some((leg) => leg.kind === 'bike') ? 'bike' : 'walk';
  const key = rides.length > 0 ? rides.join('-') : direct;
  return option.park_and_ride ? `park${option.park_and_ride.lot_id}-${key}` : key;
}
