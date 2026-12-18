import type { Language } from './language.ts';

/*
 * The departures board is one HTML page that lives in packages/server and is written in English. The site serves it
 * from /api/departures-board and swaps its English text for French here, so the server package does not change.
 * Every edit names the exact source it replaces, and the tests check each one against the real page, so a
 * rewording in the server fails a test instead of leaving a string in English.
 */

/** Every user-visible string the board draws. French must give the same keys as English. */
export type BoardCopy = {
  readonly title: string;
  readonly loading: string;
  readonly refresh: string;
  readonly route: string;
  readonly destination: string;
  readonly departs: string;
  readonly status: string;
  readonly platform: string;
  readonly noDepartures: string;
  readonly alertsLabel: string;
  readonly whereBuses: string;
  readonly mapPending: string;
  readonly mapUnsupported: string;
  readonly mapFailed: string;
  readonly mapNoStop: string;
  readonly noBuses: string;
  readonly oneBus: string;
  readonly manyBuses: (count: string) => string;
  readonly now: string;
  readonly minutes: (count: string) => string;
  readonly hoursMinutes: (hours: string, minutes: string) => string;
  readonly oneDay: string;
  readonly manyDays: (count: string) => string;
  readonly cancelled: string;
  readonly scheduled: string;
  readonly liveExtra: string;
  readonly liveOnTime: string;
  readonly liveLate: (minutes: string) => string;
  readonly liveEarly: (minutes: string) => string;
  readonly notGiven: string;
  readonly notOnRoad: string;
  readonly alert: (header: string) => string;
  readonly minutesCountedFrom: (time: string) => string;
  readonly alertsUnchecked: string;
  readonly busCaption: (route: string, bus: string, near: string, seen: string) => string;
  readonly nearStop: (stop: string) => string;
  readonly notNearStop: string;
  readonly refreshFailed: string;
  readonly loadFailed: string;
  readonly cancelledRequest: string;
  readonly dateLocale: string;
  readonly clock: (hour: string, minute: string) => string;
};

const en: BoardCopy = {
  title: 'Next departures',
  loading: 'Loading departures…',
  refresh: 'Refresh',
  route: 'Route',
  destination: 'Destination',
  departs: 'Departs',
  status: 'Status',
  platform: 'Platform',
  noDepartures: 'No upcoming departures.',
  alertsLabel: 'OC Transpo alerts',
  whereBuses: 'Where the buses are',
  mapPending: 'Finding the stop and its buses…',
  mapUnsupported: 'The client cannot ask the server for bus positions.',
  mapFailed: 'Bus positions could not be loaded.',
  mapNoStop: 'This stop has no location on the map.',
  noBuses: '0 buses',
  oneBus: '1 bus',
  manyBuses: (count) => `${count} buses`,
  now: 'Now',
  minutes: (count) => `${count} min`,
  hoursMinutes: (hours, minutes) => `${hours} h ${minutes} min`,
  oneDay: 'day',
  manyDays: () => 'days',
  cancelled: 'Cancelled',
  scheduled: 'Scheduled',
  liveExtra: 'Live, extra trip',
  liveOnTime: 'Live, on time',
  liveLate: (minutes) => `Live, ${minutes} min late`,
  liveEarly: (minutes) => `Live, ${minutes} min early`,
  notGiven: 'Not given',
  notOnRoad: 'Not on the road',
  alert: (header) => `Alert: ${header}`,
  minutesCountedFrom: (time) => `Minutes counted from ${time}, Ottawa time`,
  alertsUnchecked: ' OC Transpo alerts could not be checked.',
  busCaption: (route, bus, near, seen) => `Route ${route}, bus ${bus}, ${near}, seen at ${seen}`,
  nearStop: (stop) => `near ${stop}`,
  notNearStop: 'not near a stop',
  refreshFailed: 'Could not refresh departures.',
  loadFailed: 'Departures could not be loaded.',
  cancelledRequest: 'The departures request was cancelled.',
  dateLocale: 'en-CA',
  clock: (hour, minute) => `${hour}:${minute}`,
};

const fr: BoardCopy = {
  title: 'Prochains départs',
  loading: 'Chargement des départs…',
  refresh: 'Actualiser',
  route: 'Ligne',
  destination: 'Destination',
  departs: 'Départ',
  status: 'État',
  platform: 'Quai',
  noDepartures: 'Aucun départ à venir.',
  alertsLabel: 'Alertes d’OC Transpo',
  whereBuses: 'Où sont les bus',
  mapPending: 'Recherche de l’arrêt et de ses bus…',
  mapUnsupported: 'Le client ne peut pas demander au serveur la position des bus.',
  mapFailed: 'Les positions des bus n’ont pas pu être chargées.',
  mapNoStop: 'Cet arrêt n’a pas d’emplacement sur la carte.',
  noBuses: '0 bus',
  oneBus: '1 bus',
  manyBuses: (count) => `${count} bus`,
  now: 'Maintenant',
  minutes: (count) => `${count} min`,
  hoursMinutes: (hours, minutes) => `${hours} h ${minutes} min`,
  oneDay: 'jour',
  manyDays: () => 'jours',
  cancelled: 'Annulé',
  scheduled: 'À l’horaire',
  liveExtra: 'En temps réel, départ supplémentaire',
  liveOnTime: 'En temps réel, à l’heure',
  liveLate: (minutes) => `En temps réel, ${minutes} min de retard`,
  liveEarly: (minutes) => `En temps réel, ${minutes} min d’avance`,
  notGiven: 'Non indiquée',
  notOnRoad: 'Pas sur la route',
  alert: (header) => `Alerte : ${header}`,
  minutesCountedFrom: (time) => `Minutes comptées à partir de ${time}, heure d’Ottawa`,
  alertsUnchecked: ' Les alertes d’OC Transpo n’ont pas pu être vérifiées.',
  busCaption: (route, bus, near, seen) => `Ligne ${route}, bus ${bus}, ${near}, vu à ${seen}`,
  nearStop: (stop) => `près de ${stop}`,
  notNearStop: 'loin d’un arrêt',
  refreshFailed: 'Les départs n’ont pas pu être actualisés.',
  loadFailed: 'Les départs n’ont pas pu être chargés.',
  cancelledRequest: 'La demande de départs a été annulée.',
  dateLocale: 'fr-CA',
  clock: (hour, minute) => `${hour} h ${minute}`,
};

export const BOARD_COPY: Record<Language, BoardCopy> = { en, fr };

/** A JavaScript string literal for `text`, as the board's script writes them. */
function literal(text: string): string {
  return `'${text.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}

/** A JavaScript expression that builds `build(...parts)` from named values. */
function template(build: (...parts: string[]) => string, names: readonly string[]): string {
  const marks = names.map((name) => `\u0000${name}\u0000`);
  const [head, ...rest] = build(...marks).split('\u0000');
  const pieces: string[] = [];
  if (head) pieces.push(literal(head));
  for (let i = 0; i < rest.length; i += 2) {
    pieces.push(rest[i] as string);
    const tail = rest[i + 1];
    if (tail) pieces.push(literal(tail));
  }
  return pieces.join(' + ');
}

export type BoardEdit = { readonly find: string; readonly replace: string; readonly count: number };

/** The places the English page says something, and what French puts there. Exported for the tests. */
export function boardEdits(language: Exclude<Language, 'en'>): readonly BoardEdit[] {
  const from = BOARD_COPY.en;
  const to = BOARD_COPY[language];
  const edit = (find: string, replace: string, count = 1): BoardEdit => ({ find, replace, count });
  return [
    edit('<html lang="en">', '<html lang="fr-CA">'),
    edit(`<title>${from.title}</title>`, `<title>${to.title}</title>`),
    edit(from.loading, to.loading, 2),
    edit(`>${from.refresh}</button>`, `>${to.refresh}</button>`),
    edit(
      `<th scope="col">${from.route}</th><th scope="col">${from.destination}</th><th scope="col">${from.departs}</th><th scope="col">${from.status}</th><th scope="col" id="platform">${from.platform}</th>`,
      `<th scope="col">${to.route}</th><th scope="col">${to.destination}</th><th scope="col">${to.departs}</th><th scope="col">${to.status}</th><th scope="col" id="platform">${to.platform}</th>`,
    ),
    edit(`hidden>${from.noDepartures}</p>`, `hidden>${to.noDepartures}</p>`),
    edit(`aria-label="${from.alertsLabel}"`, `aria-label="${to.alertsLabel}"`),
    edit(`>${from.whereBuses}</h2>`, `>${to.whereBuses}</h2>`),
    edit(`aria-label="${from.noBuses}"`, `aria-label="${to.noBuses}"`),
    edit(`'aria-label', ${literal(from.noBuses)}`, `'aria-label', ${literal(to.noBuses)}`),
    edit(literal(from.mapPending), literal(to.mapPending)),
    edit(literal(from.mapUnsupported), literal(to.mapUnsupported)),
    edit(literal(from.mapFailed), literal(to.mapFailed)),
    edit(literal(from.mapNoStop), literal(to.mapNoStop)),
    edit('var text = time.slice(11, 16);', `var text = ${template(to.clock, ['Number(time.slice(11, 13))', 'time.slice(14, 16)'])};`),
    edit(literal(from.dateLocale), literal(to.dateLocale)),
    edit(
      `if (minutes < 1) return ${literal(from.now)};
    if (minutes < 60) return minutes + ' min';
    if (minutes < 1440) return Math.floor(minutes / 60) + ' h ' + (minutes % 60) + ' min';
    return Math.floor(minutes / 1440) + (minutes < 2880 ? ' day' : ' days');`,
      `if (minutes < 1) return ${literal(to.now)};
    if (minutes < 60) return ${template(to.minutes, ['minutes'])};
    if (minutes < 1440) return ${template(to.hoursMinutes, ['Math.floor(minutes / 60)', '(minutes % 60)'])};
    return Math.floor(minutes / 1440) + ' ' + (minutes < 2880 ? ${literal(to.oneDay)} : ${literal(to.manyDays('2'))});`,
    ),
    edit(`['${from.cancelled}']`, `[${literal(to.cancelled)}]`),
    edit(`['${from.scheduled}']`, `[${literal(to.scheduled)}]`),
    edit(`['${from.liveExtra}']`, `[${literal(to.liveExtra)}]`),
    edit(
      `late === 0 ? ${literal(from.liveOnTime)} : 'Live, ' + Math.abs(late) + ' min ' + (late > 0 ? 'late' : 'early')`,
      `late === 0 ? ${literal(to.liveOnTime)} : (late > 0 ? ${template(to.liveLate, ['Math.abs(late)'])} : ${template(to.liveEarly, ['Math.abs(late)'])})`,
    ),
    edit(literal(from.notGiven), literal(to.notGiven)),
    edit(literal(from.notOnRoad), literal(to.notOnRoad)),
    edit(`['Alert: ' + alert.header]`, `[${template(to.alert, ['alert.header'])}]`),
    edit(
      `'Minutes counted from ' + clock(data.reference_time, '') + ', Ottawa time'`,
      template(to.minutesCountedFrom, ["clock(data.reference_time, '')"]),
    ),
    edit(literal(from.alertsUnchecked), literal(to.alertsUnchecked)),
    edit(
      `var near = bus.near_stop ? 'near ' + bus.near_stop : 'not near a stop';
    return 'Route ' + bus.route + ', bus ' + bus.bus_number + ', ' + near + ', seen at ' + clock(bus.seen_at, view.board.reference_time);`,
      `var near = bus.near_stop ? ${template(to.nearStop, ['bus.near_stop'])} : ${literal(to.notNearStop)};
    return ${template(to.busCaption, ['bus.route', 'bus.bus_number', 'near', 'clock(bus.seen_at, view.board.reference_time)'])};`,
    ),
    edit(`aria-label', count === 1 ? ${literal(from.oneBus)} : count + ' buses'`, `aria-label', count === 1 ? ${literal(to.oneBus)} : ${template(to.manyBuses, ['count'])}`),
    edit(literal(from.refreshFailed), literal(to.refreshFailed)),
    edit(literal(from.loadFailed), literal(to.loadFailed)),
    edit(literal(from.cancelledRequest), literal(to.cancelledRequest)),
  ];
}

/** The board page in `language`. English is the page as the server wrote it. */
export function localizeBoard(html: string, language: Language): string {
  if (language === 'en') return html;
  let result = html;
  for (const { find, replace } of boardEdits(language)) result = result.replaceAll(find, () => replace);
  return result;
}
