'use client';

import { DayPicker, TZDate } from 'react-day-picker';
import { enCA, frCA } from 'react-day-picker/locale';
import type { Language } from '../language.ts';
import { ottawaNow } from '../ottawa-time.ts';

const OTTAWA = 'America/Toronto';
const CALENDAR_LOCALE = { en: enCA, fr: frCA } as const;

/** A month calendar for one day in Ottawa, as YYYY-MM-DD. */
export function Calendar({ language, date, onPick }: { language: Language; date: string; onPick: (date: string) => void }) {
  const [year, month, day] = date.split('-').map(Number);
  const selected = new TZDate(year!, month! - 1, day!, OTTAWA);
  return (
    <DayPicker
      mode="single"
      required
      timeZone={OTTAWA}
      locale={CALENDAR_LOCALE[language]}
      selected={selected}
      defaultMonth={selected}
      onSelect={(picked) => onPick(ottawaNow(picked.getTime()).slice(0, 10))}
    />
  );
}
