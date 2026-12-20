import { cached } from '../cached.ts';
import type { Language } from '../traffic/feeds.ts';
import type { LiveReading } from './live-feed.ts';

export type AlertKind = 'elevator' | 'service';

/**
 * A notice OC Transpo staff post about a detour, a stop closure, a replacement bus or an O-Train disruption. OC Transpo
 * publishes these only as RSS: its GTFS-realtime API has no alerts feed.
 */
export type ServiceAlert = {
  /** The same number in both languages. */
  readonly id: string;
  /** 'elevator' for elevator or escalator notices, 'service' for all other notices. */
  readonly kind: AlertKind;
  readonly header: string;
  /** The opening paragraphs, which say what changes and when, as plain text. */
  readonly description: string;
  /** Route short names, as the timetable writes them. */
  readonly routes: readonly string[];
  /** 4-digit stop codes. */
  readonly stops: readonly string[];
  /** Normalized station names extracted from the notice header (e.g. ["blair"], ["tunneys pasture"]). */
  readonly stations: readonly string[];
  /** When OC Transpo posted it, in Unix seconds. The feed has no end time: a notice stays listed while it applies. */
  readonly published: number;
  readonly url: string;
};

export type ServiceAlerts = {
  /** When the feed was read, in Unix seconds. */
  readonly at: number;
  readonly alerts: readonly ServiceAlert[];
};

export type ServiceAlertFeed = { alerts(language: Language): Promise<LiveReading<ServiceAlerts>> };

export type FetchText = (url: string) => Promise<string>;

const TTL_MS = 60_000;
const TIMEOUT_MS = 5_000;
const DESCRIPTION_CHARS = 400;

export const fetchText: FetchText = async (url) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
};

export const NO_SERVICE_ALERTS: ServiceAlertFeed = {
  alerts: async () => ({ status: 'unavailable', reason: 'OC Transpo’s alerts are not read on this server.' }),
};

/**
 * Neither language rejects: without alerts every other answer still works. Routes and stops always come from the English
 * feed, because the French one leaves out some of the stop tables.
 */
export function createServiceAlertFeed(fetchFeed: FetchText = fetchText, clock: () => number = Date.now): ServiceAlertFeed {
  const reader = (language: Language) =>
    cached(TTL_MS, clock, async (): Promise<LiveReading<ServiceAlerts>> => {
      try {
        const xml = await fetchFeed(`https://www.octranspo.com/${language}/feeds/updates-${language}/`);
        return { status: 'checked', feed: { at: Math.floor(clock() / 1000), alerts: readServiceAlerts(xml) } };
      } catch (error) {
        console.error(`ottawamcp OC Transpo ${language} alerts feed failed:`, error);
        return { status: 'unavailable', reason: 'OC Transpo’s alerts feed did not answer.' };
      }
    });
  const english = reader('en');
  const french = reader('fr');
  return {
    alerts: async (language) => {
      if (language === 'en') return english();
      const [en, fr] = await Promise.all([english(), french()]);
      if (en.status === 'unavailable' || fr.status === 'unavailable') return en.status === 'unavailable' ? en : fr;
      const texts = new Map(fr.feed.alerts.map((alert) => [alert.id, alert]));
      const alerts = en.feed.alerts.map((alert) => {
        const translated = texts.get(alert.id);
        return translated ? { ...alert, header: translated.header, description: translated.description, url: translated.url } : alert;
      });
      return { status: 'checked', feed: { at: en.feed.at, alerts } };
    },
  };
}

/**
 * Alerts that name one of `routes` or `stops`, or that name one of `stations` when the notice is an
 * elevator/escalator outage or names no routes or stops.
 */
export function alertsFor(
  alerts: readonly ServiceAlert[],
  routes: Iterable<string>,
  stops: Iterable<string>,
  stations: Iterable<string> = [],
): ServiceAlert[] {
  const routeSet = new Set(routes);
  const stopSet = new Set(stops);
  const stationSet = new Set<string>();
  for (const station of stations) {
    for (const name of normalizeStationName(station)) stationSet.add(name);
  }
  return alerts.filter(
    (alert) =>
      alert.routes.some((route) => routeSet.has(route)) ||
      alert.stops.some((stop) => stopSet.has(stop)) ||
      ((alert.kind === 'elevator' || (alert.routes.length === 0 && alert.stops.length === 0)) &&
        alert.stations.some((station) => stationSet.has(station))),
  );
}

const ELEVATOR_PATTERN = /\b(?:elevators?|escalators?|ascenseurs?|escaliers?\s+m[eé]caniques?)\b/i;
const CLAUSE_SPLIT = /[:;,()–—]|--|\&|\b(?:and|et|between|entre|to|from|at|on|for|during|of|with|near|in|entering|exiting)\b/i;
const LEADING_FILLER =
  /^(?:(?:the|all|a|an|la|le|les|du|des|de|routes?|service|impact|impacts|stop|stops|relocation|notice|detour|elevator|elevators|escalator|escalators|public|washrooms?|outage|out|maintenance|replacement|access|closed|closure|temporary|permanent|updated?|ascenseurs?|escaliers?\s+mecaniques?|toilettes?|publiques?|avis|deplacement|fermeture|repercussions?)\s+)+/i;

/** 'elevator' when the notice header mentions an elevator or escalator, 'service' otherwise. */
export function alertKind(header: string): AlertKind {
  return ELEVATOR_PATTERN.test(header) ? 'elevator' : 'service';
}

/** Normalizes a station or stop name (splitting bilingual `A / B` names) for alert matching. */
export function normalizeStationName(name: string): string[] {
  return unique(
    name
      .split('/')
      .map((part) =>
        part
          .toLowerCase()
          .replace(/['’‘]/g, '')
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '')
          .replace(/[-–—]/g, ' ')
          .replace(/\bstations?\b/g, ' ')
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
      )
      .filter((part) => part.length >= 3),
  );
}

/** Extracts normalized station names from a notice header (English `<Name> Station` and French `Station <Name>`). */
export function stationsInHeader(header: string): string[] {
  const found: string[] = [];
  for (const rawClause of header.split(CLAUSE_SPLIT)) {
    const clause = rawClause.trim();
    if (!clause) continue;
    const enMatch = /^(.+?)\s+stations?\b/i.exec(clause);
    if (enMatch) {
      const cleaned = enMatch[1]!
        .normalize('NFD')
        .replace(/\p{Diacritic}/gu, '')
        .replace(LEADING_FILLER, '')
        .trim();
      found.push(...normalizeStationName(cleaned));
      continue;
    }
    const frMatch = /(?:^|\s)stations?\s+(?!(?:road|rd|ave|avenue|st|street|blvd|dr|drive)\b)(.+)$/i.exec(clause);
    if (frMatch) {
      found.push(...normalizeStationName(frMatch[1]!));
    }
  }
  return unique(found);
}

/** Reads OC Transpo's "Live Updates" RSS feed. Throws when it is not that feed. */
export function readServiceAlerts(xml: string): ServiceAlert[] {
  if (!/<rss[\s>]/.test(xml) || !xml.includes('<channel>')) throw new Error('not an RSS feed');
  const alerts: ServiceAlert[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    try {
      alerts.push(readItem(item!));
    } catch {
      // Skip an individual malformed item rather than dropping the entire feed.
    }
  }
  return alerts;
}

function readItem(item: string): ServiceAlert {
  const field = (name: string) => [...item.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map(([, value]) => cdata(value!));
  const header = text(field('title')[0] ?? '');
  const rawUrl = field('link')[0]?.trim() || field('guid')[0]?.trim() || '';
  const url = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
  const id = /(\d+)\/?$/.exec(rawUrl)?.[1];
  const published = Date.parse(field('pubDate')[0] ?? '');
  if (!header || !id || Number.isNaN(published)) throw new Error(`an alert has no title, id or date: ${item.slice(0, 200)}`);
  const html = field('description')[0] ?? '';
  const named = field('category').flatMap((category) => /^affectedRoutes-(.*)$/.exec(category.trim())?.[1]?.split(',') ?? []);
  return {
    id,
    kind: alertKind(header),
    header,
    description: summary(html, header),
    routes: unique([
      ...named.map((route) => route.trim()).filter(Boolean),
      ...trainLines(header),
      ...listedRoutes(text(`${header} ${html}`)),
    ]),
    stops: unique([...`${header} ${text(html)}`.matchAll(/(?:#|n°|\bno)\s?(\d{4})(?!\d)/g)].map(([, code]) => code!)),
    stations: stationsInHeader(header),
    published: published / 1000,
    url,
  };
}

/** "Line 1", "Ligne 1" and the R1 buses that replace it all affect riders of route 1. */
function trainLines(header: string): string[] {
  return [...header.matchAll(/\b(?:Line|Ligne)\s+(\d)\b|\bR(\d)\b/g)].map(([, line, replacement]) => (line ?? replacement)!);
}

/** "Routes 70, 73, 74, 99" and "circuits 61, 62 et 63" name those routes. N39 is route 39. */
function listedRoutes(prose: string): string[] {
  const found: string[] = [];
  const separator = /^\s*(?:,\s*(?:and|et)?|&|\band\b|\bet\b)\s*/i;
  for (const match of prose.matchAll(/\b(?:routes?|circuits?)\s+/gi)) {
    let rest = prose.slice(match.index! + match[0].length);
    const numbers: string[] = [];
    while (rest) {
      const number = /^(N?)(\d{1,3})\b/.exec(rest);
      if (!number) break;
      numbers.push(number[2]!);
      rest = rest.slice(number[0].length);
      const between = separator.exec(rest);
      if (!between) break;
      rest = rest.slice(between[0].length);
    }
    if (numbers.length > 1) found.push(...numbers);
  }
  return found;
}

/** The paragraphs before the first heading, or the whole notice when it starts with one, without the date OC Transpo puts in front. */
function summary(html: string, header: string): string {
  const undated = html.replace(/^\s*(?:\p{L}+ \d{1,2}|\d{1,2} \p{L}+),? \d{4} -/u, '');
  const intro = text(undated.split(/<h\d/)[0]!) || text(undated).replace(header, '').trim();
  if (intro.length <= DESCRIPTION_CHARS) return intro;
  const cut = intro.lastIndexOf(' ', DESCRIPTION_CHARS);
  return `${intro.slice(0, cut > 0 ? cut : DESCRIPTION_CHARS)}…`;
}

const cdata = (value: string) => value.replace(/^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/, '$1');

function text(html: string): string {
  return decodeEntities(html.replace(/<!--[\s\S]*?(?:-->|$)/g, ' ').replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .replace(/ ([.,;:)])/g, '$1')
    .trim();
}

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—',
  hellip: '…', laquo: '«', raquo: '»', deg: '°', eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', euml: 'ë',
  agrave: 'à', Agrave: 'À', acirc: 'â', ccedil: 'ç', Ccedil: 'Ç', icirc: 'î', iuml: 'ï', ocirc: 'ô', ucirc: 'û', ugrave: 'ù',
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name.startsWith('#x') || name.startsWith('#X')) {
      const codePoint = Number.parseInt(name.slice(2), 16);
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : whole;
    }
    if (name.startsWith('#')) {
      const codePoint = Number(name.slice(1));
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : whole;
    }
    return ENTITIES[name] ?? whole;
  });
}

const unique = (values: readonly string[]) => [...new Set(values)];
