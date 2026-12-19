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
  liveLate: 'Live, {minutes} min late',
  liveEarly: 'Live, {minutes} min early',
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
  liveLate: 'En temps réel, {minutes} min de retard',
  liveEarly: 'En temps réel, {minutes} min d’avance',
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
