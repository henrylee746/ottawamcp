import type { Language } from './language.ts';

/*
 * Tool times are ISO 8601 with Ottawa's own offset ("2026-12-18T08:00:00-05:00"), so the local date and
 * clock are read from the text. The browser's time zone never takes part.
 */

const LOCALE = { en: 'en-CA', fr: 'fr-CA' } as const;
const MINUTE = 60_000;

/** "08:05", or "8 h 05" in French. */
export function clock(iso: string, language: Language): string {
  const hour = iso.slice(11, 13);
  const minute = iso.slice(14, 16);
  return language === 'fr' ? `${Number(hour)} h ${minute}` : `${hour}:${minute}`;
}

/** The moment `time` as ISO text on Ottawa's clock. */
export function inOttawa(time: number): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  }).formatToParts(time);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
  const offset = part('timeZoneName')?.replace('GMT', '');
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}:${part('second')}${offset}`;
}

/** "Friday, December 18" for the date part of an ISO time. */
export function day(iso: string, language: Language): string {
  return new Intl.DateTimeFormat(LOCALE[language], { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${iso.slice(0, 10)}T00:00Z`),
  );
}

/** "Dec 18, 2026, 19:00", for the dates of road events. */
export function dateAndClock(iso: string, language: Language): string {
  const date = new Intl.DateTimeFormat(LOCALE[language], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T00:00Z`));
  return `${date}, ${clock(iso, language)}`;
}

export const sameDay = (a: string, b: string) => a.slice(0, 10) === b.slice(0, 10);

/** Minutes between two times as `clock` shows them, so that the numbers on the page add up. */
export function minutesBetween(from: string, to: string): number {
  return Math.floor(Date.parse(to) / MINUTE) - Math.floor(Date.parse(from) / MINUTE);
}

/** "28 min" or "1 h 05". */
export function duration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}

/** Ottawa's current date and time in the form a `datetime-local` input takes. */
export function ottawaNow(now = Date.now()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

/** How a live time compares with the timetable, or null when the time is only scheduled. */
export function lateMinutes(ride: { status: string; scheduled: string; expected: string }): number | null {
  return ride.status === 'predicted' ? minutesBetween(ride.scheduled, ride.expected) : null;
}
