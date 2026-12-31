import type { BusNotice } from '../live/bus-notice.ts';
import { LIVE_NOTES } from './live-check.ts';

export const DEPARTURES_LANGUAGES = ['en', 'fr'] as const;
export type DeparturesLanguage = (typeof DEPARTURES_LANGUAGES)[number];

/*
 * Every user-visible word of the departures board, per language. `{name}` marks a value the board's script fills in.
 * English is written first and French is typed from its keys, so a key missing in French is a type error.
 */
const en = {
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
  mapNoBus: 'No bus is reporting its position yet',
  noBuses: '0 buses',
  oneBus: '1 bus',
  manyBuses: '{count} buses',
  now: 'Now',
  minutes: '{count} min',
  hoursMinutes: '{hours} h {minutes} min',
  oneDay: 'day',
  manyDays: 'days',
  cancelled: 'Cancelled',
  scheduled: 'Scheduled',
  liveExtra: 'Live, extra trip',
  liveOnTime: 'Live, on time',
  notStarted: 'Not started yet',
  dueToStart: 'Due to start',
  liveLate: 'Live, {minutes} min late',
  liveEarly: 'Live, {minutes} min early',
  notStartedLate: 'Not started yet, expected {minutes} min late',
  notStartedEarly: 'Not started yet, expected {minutes} min early',
  busWaiting: 'Waiting for bus to start',
  busNone: 'No bus reporting yet',
  busStuck: 'May be stuck, not moved in {minutes} min',
  notGiven: 'Not given',
  notOnRoad: 'Not on the road',
  alert: 'Alert: {header}',
  minutesCountedFrom: 'Minutes counted from {time}, Ottawa time',
  alertsUnchecked: ' OC Transpo alerts could not be checked.',
  busCaption: 'Route {route}, bus {bus}, {near}, seen at {seen}',
  nearStop: 'near {stop}',
  notNearStop: 'not near a stop',
  refreshFailed: 'Could not refresh departures.',
  loadFailed: 'Departures could not be loaded.',
  cancelledRequest: 'The departures request was cancelled.',
  dateLocale: 'en-CA',
  clock: '{hour}:{minute}',
  htmlLang: 'en',
};

export type BoardCopy = { readonly [Key in keyof typeof en]: string };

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
  mapNoBus: 'Aucun bus ne signale encore sa position',
  noBuses: '0 bus',
  oneBus: '1 bus',
  manyBuses: '{count} bus',
  now: 'Maintenant',
  minutes: '{count} min',
  hoursMinutes: '{hours} h {minutes} min',
  oneDay: 'jour',
  manyDays: 'jours',
  cancelled: 'Annulé',
  scheduled: 'À l’horaire',
  liveExtra: 'En temps réel, départ supplémentaire',
  liveOnTime: 'En temps réel, à l’heure',
  notStarted: 'Pas encore parti',
  dueToStart: 'Départ attendu',
  liveLate: 'En temps réel, {minutes} min de retard',
  liveEarly: 'En temps réel, {minutes} min d’avance',
  notStartedLate: 'Pas encore parti, {minutes} min de retard prévu',
  notStartedEarly: 'Pas encore parti, {minutes} min d’avance prévue',
  busWaiting: 'En attente du départ du bus',
  busNone: 'Aucun bus signalé pour l’instant',
  busStuck: 'Peut-être coincé, immobile depuis {minutes} min',
  notGiven: 'Non indiquée',
  notOnRoad: 'Pas sur la route',
  alert: 'Alerte : {header}',
  minutesCountedFrom: 'Minutes comptées à partir de {time}, heure d’Ottawa',
  alertsUnchecked: ' Les alertes d’OC Transpo n’ont pas pu être vérifiées.',
  busCaption: 'Ligne {route}, bus {bus}, {near}, vu à {seen}',
  nearStop: 'près de {stop}',
  notNearStop: 'loin d’un arrêt',
  refreshFailed: 'Les départs n’ont pas pu être actualisés.',
  loadFailed: 'Les départs n’ont pas pu être chargés.',
  cancelledRequest: 'La demande de départs a été annulée.',
  dateLocale: 'fr-CA',
  clock: '{shortHour} h {minute}',
  htmlLang: 'fr-CA',
};

export const BOARD_COPY: Record<DeparturesLanguage, BoardCopy> = { en, fr };

/*
 * The words of the plain-text reply, per language. `{name}` marks a value filled in by `fill`. English is written first and
 * French is typed from its keys, so a key missing in French is a type error.
 */
const textEn = {
  header: '{code} {name}, from {time}:',
  route: 'Route {route}',
  oTrain: 'O-Train {route}',
  to: 'to {headsign}',
  extraTrip: '(extra trip)',
  platform: ', platform {platform}',
  cancelled: 'CANCELLED',
  minutesAway: '{minutes} min',
  scheduled: 'scheduled',
  liveExtra: 'live, not in the timetable',
  liveOnTime: 'live, on time',
  notStarted: 'not started yet',
  dueToStart: 'due to start',
  liveLate: 'live, {minutes} min late',
  liveEarly: 'live, {minutes} min early',
  notStartedLate: 'not started yet, expected {minutes} min late',
  notStartedEarly: 'not started yet, expected {minutes} min early',
  busWaiting: 'waiting for bus to start',
  busNone: 'no bus reporting yet',
  busStuck: 'may be stuck, not moved in {minutes} min',
  alert: 'OC Transpo alert: {header}. {description} {url}',
  alertsUnchecked: 'OC Transpo alerts could not be checked: {reason}',
  nextPage: 'More departures from {at}.',
};

export type DeparturesTextCopy = { readonly [Key in keyof typeof textEn]: string };

const textFr: DeparturesTextCopy = {
  header: '{code} {name}, à partir de {time} :',
  route: 'Ligne {route}',
  oTrain: 'O-Train {route}',
  to: 'vers {headsign}',
  extraTrip: '(départ supplémentaire)',
  platform: ', quai {platform}',
  cancelled: 'ANNULÉ',
  minutesAway: '{minutes} min',
  scheduled: 'à l’horaire',
  liveExtra: 'en temps réel, non prévu à l’horaire',
  liveOnTime: 'en temps réel, à l’heure',
  notStarted: 'pas encore parti',
  dueToStart: 'départ attendu',
  liveLate: 'en temps réel, {minutes} min de retard',
  liveEarly: 'en temps réel, {minutes} min d’avance',
  notStartedLate: 'pas encore parti, {minutes} min de retard prévu',
  notStartedEarly: 'pas encore parti, {minutes} min d’avance prévue',
  busWaiting: 'en attente du départ du bus',
  busNone: 'aucun bus signalé pour l’instant',
  busStuck: 'peut-être coincé, immobile depuis {minutes} min',
  alert: 'Alerte d’OC Transpo : {header}. {description} {url}',
  alertsUnchecked: 'Les alertes d’OC Transpo n’ont pas pu être vérifiées : {reason}',
  nextPage: 'Autres départs à partir de {at}.',
};

export const TEXT_COPY: Record<DeparturesLanguage, DeparturesTextCopy> = { en: textEn, fr: textFr };

/** Replaces each `{name}` in `template` with its value. A name with no value is left as written. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (marker, name: string) => (name in values ? String(values[name]) : marker));
}

export function busNoticeText(notice: BusNotice, copy: DeparturesTextCopy = TEXT_COPY.en): string {
  if (notice.state === 'waiting_to_start') return copy.busWaiting;
  if (notice.state === 'no_bus_yet') return copy.busNone;
  return fill(copy.busStuck, { minutes: notice.stopped_minutes });
}

export function withBusNotice(label: string, notice: BusNotice | null | undefined, copy: DeparturesTextCopy = TEXT_COPY.en): string {
  if (!notice) return label;
  return notice.state === 'stuck' ? `${label} - ${busNoticeText(notice, copy)}` : busNoticeText(notice, copy);
}

/** The sentences the server writes into a `next_departures` result. */
export type DeparturesMessages = {
  readonly note: (live: 'checked' | 'unavailable', searchedDays: number | null) => string;
};

const NO_DEPARTURES_FOUND = (days: number) => `No scheduled departures in the ${days} days after the reference time.`;

export const DEPARTURES_MESSAGES: Record<DeparturesLanguage, DeparturesMessages> = {
  en: {
    note: (live, searchedDays) => (searchedDays === null ? LIVE_NOTES[live] : `${LIVE_NOTES[live]} ${NO_DEPARTURES_FOUND(searchedDays)}`),
  },
  fr: {
    note: (live, searchedDays) => {
      const note =
        live === 'checked'
          ? 'Les heures prévues viennent des flux en direct d’OC Transpo et de la STO qui ont répondu, et peuvent changer. Les heures de l’O-Train viennent de l’horaire.'
          : 'Heures de l’horaire, et non prévisions en direct. Les retards et les annulations ne sont pas connus.';
      return searchedDays === null ? note : `${note} Aucun départ prévu à l’horaire dans les ${searchedDays} jours suivant l’heure de référence.`;
    },
  },
};
