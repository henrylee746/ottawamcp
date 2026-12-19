/**
 * Writes questions.json. Every answer is computed here from the timetable database and the City's
 * Park & Ride feed, with plain SQL and no help from the server's own tools, so the set can judge them.
 * Run it again after each timetable change: an anchor that no longer holds stops the run.
 */
import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Matcher, Question, QuestionSet } from './questions.ts';

const DAY = 24 * 3600;
const SERVICE_DATE = { iso: '2027-01-19', gtfs: 20270119, dayBit: 1 << 1, previousGtfs: 20270118, previousDayBit: 1 << 0, en: 'Tuesday, January 19, 2027', fr: 'le mardi 19 janvier 2027' };
const PARK_AND_RIDE_URL = 'https://traffic.ottawa.ca/map/service/park_and_ride';
const DB_PATH = process.env['OTTAWA_GTFS_DB'] || join(import.meta.dirname, '..', '..', 'server', 'data', 'gtfs.sqlite');

const db = new DatabaseSync(DB_PATH, { readOnly: true });
const rows = (sql: string, ...params: (string | number)[]) => db.prepare(sql).all(...params) as Record<string, string | number>[];

function only<T>(found: T[], what: string): T {
  if (found.length !== 1) throw new Error(`Expected exactly one ${what}, found ${found.length}.`);
  return found[0] as T;
}

const stopCodeOf = (name: string) => String(only(rows('SELECT code FROM stop_codes WHERE name = ?', name), `stop named ${name}`)['code']);
const stopNameOf = (code: string) => String(only(rows('SELECT name FROM stop_codes WHERE code = ?', code), `stop ${code}`)['name']);
const routesAt = (code: string, mode?: string) => {
  const routes = JSON.parse(String(only(rows('SELECT routes FROM stop_codes WHERE code = ?', code), `stop ${code}`)['routes'])) as { route: string; mode: string }[];
  return routes.filter((route) => mode === undefined || route.mode === mode).map((route) => route.route);
};
const routeLongName = (agency: string, shortName: string) =>
  String(only(rows('SELECT DISTINCT long_name FROM routes WHERE agency = ? AND short_name = ?', agency, shortName), `${agency} route ${shortName}`)['long_name']);

/**
 * Seconds after local midnight of each boarding on the calendar day. A trip of the service day before
 * that runs past midnight counts here, and one of this service day that runs past midnight does not.
 * January has no daylight saving shift.
 */
function departures(code: string, route: string): number[] {
  const statement = db.prepare(
    `WITH active(service) AS (
       SELECT service FROM calendar WHERE start_date <= :date AND end_date >= :date AND (days & :dayBit) != 0
       EXCEPT SELECT service FROM calendar_dates WHERE date = :date AND added = 0
       UNION SELECT service FROM calendar_dates WHERE date = :date AND added = 1
     )
     SELECT t.start + ts.depart AS seconds
     FROM trips t
     JOIN routes r ON r.id = t.route
     JOIN timings tm ON tm.id = t.timing
     JOIN timing_stops ts ON ts.timing = tm.id
     JOIN pattern_stops ps ON ps.pattern = tm.pattern AND ps.seq = ts.seq
     JOIN stops s ON s.id = ps.stop
     WHERE r.agency = 'oc-transpo' AND r.short_name = :route AND s.code = :code AND ps.can_board = 1
       AND t.service IN (SELECT service FROM active)`,
  );
  const day = (date: number, dayBit: number) => (statement.all({ date, dayBit, route, code }) as { seconds: number }[]).map((row) => row.seconds);
  const today = day(SERVICE_DATE.gtfs, SERVICE_DATE.dayBit).filter((seconds) => seconds < DAY);
  const carriedOver = day(SERVICE_DATE.previousGtfs, SERVICE_DATE.previousDayBit)
    .filter((seconds) => seconds >= DAY)
    .map((seconds) => seconds - DAY);
  const found = [...carriedOver, ...today].sort((a, b) => a - b);
  if (found.length === 0) throw new Error(`Route ${route} has no boarding at stop ${code} on ${SERVICE_DATE.iso}.`);
  return found;
}

const clock = (seconds: number) => `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}`;

const exact = (value: string): Matcher => ({ kind: 'exact', value });
const set = (items: string[]): Matcher => ({ kind: 'set', items });
const contains = (items: string[]): Matcher => ({ kind: 'contains', items });

const questions: Question[] = [];
let counter = 0;
function add(category: Question['category'], language: Question['language'], question: string, expected: Matcher, source: string) {
  questions.push({ id: `q${String(++counter).padStart(2, '0')}`, category, language, question, expected, source });
}

const SQL_HINT = 'stop_codes table of the timetable database';

// Stop code from a station name.
for (const name of ["TUNNEY'S PASTURE", 'HURDMAN', 'LIMEBANK']) {
  add('stop-code', 'en', `What is the OC Transpo stop code of the station called ${name}? Give the 4-digit code.`, exact(stopCodeOf(name)), `${SQL_HINT}, name = ${name}`);
}
add('stop-code', 'fr', `Quel est le code d’arrêt OC Transpo de la station BAYVIEW? Donnez le code à 4 chiffres.`, exact(stopCodeOf('BAYVIEW')), `${SQL_HINT}, name = BAYVIEW`);

// Stop name from a stop code.
for (const code of ['3000', '3021', '1546']) {
  add('stop-name', 'en', `What is the name of OC Transpo stop ${code}? Give the name exactly as OC Transpo prints it on the stop.`, exact(stopNameOf(code)), `${SQL_HINT}, code = ${code}`);
}
add('stop-name', 'fr', `Quel est le nom de l’arrêt OC Transpo ${'3062'}? Donnez le nom tel qu’OC Transpo l’affiche.`, exact(stopNameOf('3062')), `${SQL_HINT}, code = 3062`);

// Routes at a stop.
for (const code of ['1030', '1041', '1075']) {
  add(
    'routes',
    'en',
    `Which OC Transpo routes serve stop ${code} (${stopNameOf(code)}) in the current timetable? Give the route numbers as a comma-separated list.`,
    set(routesAt(code)),
    `${SQL_HINT}, code = ${code}`,
  );
}
add(
  'routes',
  'en',
  'Which O-Train lines stop at Bayview station (stop 3060)? Give the line numbers as a comma-separated list.',
  set(routesAt('3060', 'o-train')),
  `${SQL_HINT}, code = 3060, mode = o-train`,
);
add(
  'routes',
  'fr',
  `Quelles routes OC Transpo desservent l’arrêt 1087 (${stopNameOf('1087')}) dans l’horaire actuel? Donnez les numéros de route séparés par des virgules.`,
  set(routesAt('1087')),
  `${SQL_HINT}, code = 1087`,
);

// Route facts.
const lineName = (agency: string, route: string) => routeLongName(agency, route).split('<>').map((end) => end.trim());
add('route', 'en', 'What are the two ends of OC Transpo route 85 in the current timetable? Give both place names.', contains(lineName('oc-transpo', '85')), 'routes table, route 85');
add('route', 'en', 'What are the two ends of OC Transpo route 99 in the current timetable? Give both place names.', contains(lineName('oc-transpo', '99')), 'routes table, route 99');
add('route', 'en', 'What are the two ends of STO route 97 in the current timetable? Give both place names.', contains(routeLongName('sto', '97').split('/').map((end) => end.trim())), 'routes table, STO route 97');
add(
  'route',
  'en',
  'Which numbers do the O-Train lines in the OC Transpo timetable have? Give them as a comma-separated list.',
  set((rows("SELECT DISTINCT short_name FROM routes WHERE agency = 'oc-transpo' AND mode = 'o-train'") as { short_name: string }[]).map((row) => row.short_name)),
  'routes table, mode = o-train',
);
add('route', 'fr', 'Quelles sont les deux extrémités de la route OC Transpo 7 dans l’horaire actuel? Donnez les deux noms de lieux.', contains(lineName('oc-transpo', '7')), 'routes table, route 7');

// Timetable.
const when = (language: 'en' | 'fr') => (language === 'en' ? `On ${SERVICE_DATE.en}` : `Pour ${SERVICE_DATE.fr}`);
const first = (code: string, route: string, language: 'en' | 'fr' = 'en') => {
  const text =
    language === 'en'
      ? `${when(language)}, what is the first scheduled departure of route ${route} from stop ${code} (${stopNameOf(code)})? Answer in 24-hour HH:MM.`
      : `${when(language)}, quelle est la première heure de départ prévue de la route ${route} à l’arrêt ${code} (${stopNameOf(code)})? Répondez en format 24 heures HH:MM.`;
  add('timetable', language, text, exact(clock(Math.min(...departures(code, route)))), `timetable, stop ${code}, route ${route}, ${SERVICE_DATE.iso}, earliest boarding`);
};
const last = (code: string, route: string) => {
  const latest = Math.max(...departures(code, route));
  add(
    'timetable',
    'en',
    `${when('en')}, what is the last scheduled departure of route ${route} from stop ${code} (${stopNameOf(code)})? Answer in 24-hour HH:MM.`,
    exact(clock(latest)),
    `timetable, stop ${code}, route ${route}, ${SERVICE_DATE.iso}, latest boarding`,
  );
};
const count = (code: string, route: string) =>
  add(
    'timetable',
    'en',
    `${when('en')}, how many scheduled departures does route ${route} have from stop ${code} (${stopNameOf(code)})? Answer with a number.`,
    exact(String(departures(code, route).length)),
    `timetable, stop ${code}, route ${route}, ${SERVICE_DATE.iso}, count of boardings`,
  );
first('1030', '80');
first('1075', '73');
first('3023', '1');
first('1075', '73', 'fr');
last('1041', '110');
last('1075', '73');
count('1030', '80');
count('1041', '110');

// Park & Ride, from the City's open data feed.
type Lot = { name: string; capacity: number; permits_required?: boolean; free_parking_available?: boolean };
const feed = (await (await fetch(PARK_AND_RIDE_URL, { signal: AbortSignal.timeout(15_000) })).json()) as { park_and_rides: Lot[] };
const lot = (name: string) => only(feed.park_and_rides.filter((candidate) => candidate.name === name), `Park & Ride ${name}`);
const parkAndRideFetchedAt = new Date().toISOString();
const biggest = [...feed.park_and_rides].sort((a, b) => b.capacity - a.capacity);
if (biggest[0]!.capacity === biggest[1]!.capacity) throw new Error('The largest Park & Ride lot is tied, so "largest" has no single answer.');
add('park-and-ride', 'en', 'How many parking spaces does the Terry Fox Park & Ride lot have in total? Answer with a number.', exact(String(lot('Terry Fox').capacity)), 'City park_and_ride feed, Terry Fox capacity');
add('park-and-ride', 'fr', 'Combien de places de stationnement le parc-o-bus Fallowfield compte-t-il au total? Répondez par un nombre.', exact(String(lot('Fallowfield').capacity)), 'City park_and_ride feed, Fallowfield capacity');
add('park-and-ride', 'en', 'Which OC Transpo Park & Ride lot has the most parking spaces? Give its name.', exact(biggest[0]!.name), 'City park_and_ride feed, largest capacity');
add(
  'park-and-ride',
  'en',
  'Does the Baseline Park & Ride lot require a permit to park there? Answer yes or no.',
  exact(lot('Baseline').permits_required ? 'yes' : 'no'),
  'City park_and_ride feed, Baseline permits_required',
);

// Hand-checked against OC Transpo's published schedules and route list on octranspo.com (2026-12-19), not from gtfs.sqlite.
add(
  'route',
  'en',
  'What are the two ends of OC Transpo route 6 in the current timetable? Give both place names.',
  contains(['Greenboro', 'Rockcliffe']),
  'OC Transpo published route list (https://www.octranspo.com/en/plan-your-trip/schedules-maps/), route 6',
);
add(
  'route',
  'fr',
  'Quelles sont les deux extrémités de la route OC Transpo 12 dans l’horaire actuel? Donnez les deux noms de lieux.',
  contains(['Blair', "Tunney's Pasture"]),
  'OC Transpo published route list (https://www.octranspo.com/en/plan-your-trip/schedules-maps/), route 12',
);
add(
  'timetable',
  'en',
  'On Sunday, December 20, 2026, what is the first scheduled departure of route 7 from stop 3025 (ST-LAURENT) at or after 05:00? Answer in 24-hour HH:MM.',
  exact('05:44'),
  'OC Transpo published timetable rte=7 date=20261220 dir0 (https://www.octranspo.com/en/plan-your-trip/schedules-maps/?rte=7&date=20261220)',
);
add(
  'timetable',
  'en',
  'On Sunday, December 20, 2026, what is the last scheduled departure of O-Train line 4 from stop 3039 (AIRPORT ~ AÉROPORT) before midnight? Answer in 24-hour HH:MM.',
  exact('23:47'),
  'OC Transpo published timetable rte=4 date=20261220 dir0 (https://www.octranspo.com/en/plan-your-trip/schedules-maps/?rte=4&date=20261220)',
);
add(
  'timetable',
  'fr',
  'Pour le dimanche 20 décembre 2026, quelle est la première heure de départ prévue de l’O-Train ligne 4 à l’arrêt 3039 (AIRPORT ~ AÉROPORT) à partir de 05:00? Répondez en format 24 heures HH:MM.',
  exact('07:56'),
  'OC Transpo published timetable rte=4 date=20261220 dir0 (https://www.octranspo.com/en/plan-your-trip/schedules-maps/?rte=4&date=20261220)',
);
add(
  'timetable',
  'en',
  'On Sunday, December 20, 2026, what is the first scheduled departure of route 6 from stop 3009 (RIDEAU) at or after 05:00? Answer in 24-hour HH:MM.',
  exact('06:53'),
  'OC Transpo published timetable rte=6 date=20261220 dir0 (https://www.octranspo.com/en/plan-your-trip/schedules-maps/?rte=6&date=20261220)',
);

const meta = Object.fromEntries((rows('SELECT key, value FROM meta') as { key: string; value: string }[]).map((row) => [row.key, row.value]));
const set_: QuestionSet = {
  about: 'public transit and parking in Ottawa, Canada',
  feed: {
    timetableImportedAt: meta['imported_at'] ?? '',
    timetableLastModified: meta['source_last_modified:oc-transpo'] ?? '',
    serviceDate: SERVICE_DATE.iso,
    parkAndRideFetchedAt,
  },
  questions,
};
writeFileSync(join(import.meta.dirname, '..', 'questions.json'), `${JSON.stringify(set_, null, 2)}\n`);
console.log(`Wrote ${questions.length} questions.`);
