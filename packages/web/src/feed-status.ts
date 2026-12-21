import type { FeedStatus } from '@ottawamcp/server';
import type { Language } from './language.ts';

export type Health = 'ok' | 'warn' | 'bad';
export type FeedRow = { readonly key: string; readonly label: string; readonly health: Health; readonly text: string };
export type FeedSummary = { readonly health: Health; readonly line: string; readonly rows: readonly FeedRow[] };

const WORDS = {
  en: {
    live: 'Live data',
    timetable: 'Timetable',
    trips: 'Live predictions',
    buses: 'Bus positions',
    ocTrips: 'OC Transpo predictions',
    ocBuses: 'OC Transpo bus positions',
    stoTrips: 'STO predictions',
    stoBuses: 'STO bus positions',
    alerts: 'OC Transpo alerts',
    roadEvents: 'Road events',
    parkAndRide: 'Park & Ride lots',
    ago: (age: string) => `${age} old`,
    unavailable: 'unavailable',
    answering: 'answering',
    through: (date: string) => `to ${date}`,
    daysLeft: (days: number) => (days === 1 ? '1 day left' : `${days} days left`),
    endsIn: (days: number, date: string) => `ends ${date} (${days === 1 ? '1 day' : `${days} days`})`,
    ended: (date: string) => `ended ${date}`,
    notStarted: (date: string) => `starts ${date}`,
    checked: (age: string) => `checked ${age} ago`,
    seconds: (n: number) => `${n} s`,
    minutes: (n: number) => `${n} min`,
    hours: (n: number) => `${n} h`,
    days: (n: number) => `${n} d`,
  },
  fr: {
    live: 'Données en direct',
    timetable: 'Horaire',
    trips: 'Prévisions en direct',
    buses: 'Positions des autobus',
    ocTrips: 'Prévisions d’OC Transpo',
    ocBuses: 'Positions des autobus d’OC Transpo',
    stoTrips: 'Prévisions de la STO',
    stoBuses: 'Positions des autobus de la STO',
    alerts: 'Avis d’OC Transpo',
    roadEvents: 'Événements routiers',
    parkAndRide: 'Parcs-o-bus',
    ago: (age: string) => `de ${age}`,
    unavailable: 'indisponible',
    answering: 'répond',
    through: (date: string) => `jusqu’au ${date}`,
    daysLeft: (days: number) => (days <= 1 ? `${days} jour restant` : `${days} jours restants`),
    endsIn: (days: number, date: string) => `se termine le ${date} (${days <= 1 ? `${days} jour` : `${days} jours`})`,
    ended: (date: string) => `terminé le ${date}`,
    notStarted: (date: string) => `commence le ${date}`,
    checked: (age: string) => `vérifié il y a ${age}`,
    seconds: (n: number) => `${n} s`,
    minutes: (n: number) => `${n} min`,
    hours: (n: number) => `${n} h`,
    days: (n: number) => `${n} j`,
  },
} as const;

/** `45 s`, `3 min`, `5 h` or `2 d`, rounded down to the largest unit. */
export function ageText(seconds: number, language: Language): string {
  const w = WORDS[language];
  if (seconds < 60) return w.seconds(Math.max(0, Math.floor(seconds)));
  if (seconds < 3600) return w.minutes(Math.floor(seconds / 60));
  if (seconds < 86_400) return w.hours(Math.floor(seconds / 3600));
  return w.days(Math.floor(seconds / 86_400));
}

const shortDate = (isoDate: string, language: Language) =>
  new Date(`${isoDate}T12:00:00Z`).toLocaleDateString(`${language}-CA`, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/** Turns the server's status into what the page shows. `nowMs` lets the ages keep counting between reads. */
export function describeStatus(status: FeedStatus, language: Language, nowMs: number): FeedSummary {
  const w = WORDS[language];
  const readAt = Date.parse(status.checkedAt);
  const elapsed = Math.max(0, (nowMs - readAt) / 1000);

  /** The row for the list, and the few words that stand for it in the one-line summary. */
  const timetable = ((): { row: FeedRow; short: string } => {
    const t = status.timetable;
    const row = (health: Health, text: string, short = text): { row: FeedRow; short: string } => ({ row: { key: 'timetable', label: w.timetable, health, text }, short });
    if ('reason' in t) return row('bad', t.reason, w.unavailable);
    const end = shortDate(t.feedEnd, language);
    const checked = t.checkedAt === null ? '' : `, ${w.checked(ageText((nowMs - Date.parse(t.checkedAt)) / 1000, language))}`;
    if (t.status === 'ended') return row('bad', w.ended(end));
    if (t.status === 'not-started') return row('bad', w.notStarted(shortDate(t.feedStart, language)));
    if (t.status === 'ends-soon') return row('warn', `${w.endsIn(t.daysLeft, end)}${checked}`, w.endsIn(t.daysLeft, end));
    return row('ok', `${w.through(end)} (${w.daysLeft(t.daysLeft)})${checked}`, w.through(end));
  })();

  const live = (key: string, label: string, feed: FeedStatus['liveTrips']): FeedRow =>
    feed.status === 'ok'
      ? { key, label, health: 'ok', text: w.ago(ageText(feed.ageSeconds + elapsed, language)) }
      : { key, label, health: 'warn', text: `${w.unavailable}: ${feed.reason}` };
  const city = (key: string, label: string, feed: FeedStatus['roadEvents']): FeedRow =>
    feed.status === 'ok' ? { key, label, health: 'ok', text: w.answering } : { key, label, health: 'warn', text: `${w.unavailable}: ${feed.reason}` };

  const trips = live('liveTrips', w.trips, status.liveTrips);
  const agencies = status.liveAgencies;
  const liveRows = agencies
    ? [
        live('liveTrips:ocTranspo', w.ocTrips, agencies.ocTranspo.trips),
        live('liveBuses:ocTranspo', w.ocBuses, agencies.ocTranspo.buses),
        live('liveTrips:sto', w.stoTrips, agencies.sto.trips),
        live('liveBuses:sto', w.stoBuses, agencies.sto.buses),
      ]
    : [trips, live('liveBuses', w.buses, status.liveBuses)];
  const downAgencies = agencies
    ? [
        ...(agencies.ocTranspo.trips.status === 'down' || agencies.ocTranspo.buses.status === 'down' ? ['OC Transpo'] : []),
        ...(agencies.sto.trips.status === 'down' || agencies.sto.buses.status === 'down' ? ['STO'] : []),
      ]
    : [];
  const rows = [
    ...liveRows,
    live('alerts', w.alerts, status.alerts),
    city('roadEvents', w.roadEvents, status.roadEvents),
    city('parkAndRide', w.parkAndRide, status.parkAndRide),
    timetable.row,
  ];
  const health: Health = timetable.row.health === 'bad' ? 'bad' : rows.some((row) => row.health !== 'ok') ? 'warn' : 'ok';
  const liveNote = downAgencies.length > 0 ? ` (${downAgencies.join(', ')} ${w.unavailable})` : '';
  const liveText = trips.health === 'ok' ? `${w.live} ${trips.text}${liveNote}` : `${w.live} ${w.unavailable}`;
  return { health, line: `${liveText} · ${w.timetable} ${timetable.short}`, rows };
}
