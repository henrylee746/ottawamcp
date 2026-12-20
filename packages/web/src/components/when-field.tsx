'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { DayPicker, TZDate } from 'react-day-picker';
import { enCA, frCA } from 'react-day-picker/locale';
import { dateAndClock, ottawaNow } from '../ottawa-time.ts';
import type { When } from '../trip-url.ts';
import { useCopy } from './locale.tsx';

const COMMIT_MS = 600;
const OTTAWA = 'America/Toronto';
const CALENDAR_LOCALE = { en: enCA, fr: frCA } as const;

export function WhenField({ when, onChange }: { when: When; onChange: (when: When) => void }) {
  const { copy } = useCopy();
  const id = useId();
  const modes = [
    { kind: 'now', label: copy.now },
    { kind: 'depart_at', label: copy.departAt },
    { kind: 'arrive_by', label: copy.arriveBy },
  ] as const;

  return (
    <fieldset className="when">
      <legend className="visually-hidden">{copy.when}</legend>
      <div className="modes">
        {modes.map(({ kind, label }) => (
          <label key={kind}>
            <input
              type="radio"
              className="visually-hidden"
              name={id}
              checked={when.kind === kind}
              onChange={() => onChange(kind === 'now' ? { kind } : { kind, at: when.kind === 'now' ? ottawaNow() : when.at })}
            />
            {label}
          </label>
        ))}
      </div>
      {when.kind !== 'now' && <DateTimePicker key={when.kind} value={when.at} onCommit={(at) => onChange({ kind: when.kind, at })} />}
    </fieldset>
  );
}

/** Commits a little after the last change, because the browser reports each typed digit. */
function DateTimePicker({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const { language, copy } = useCopy();
  const id = useId();
  const [draft, setDraft] = useState(value);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;
  useEffect(() => setDraft(value), [value]);
  useEffect(() => {
    if (draft === value) return;
    const timer = setTimeout(() => commitRef.current(draft), COMMIT_MS);
    return () => clearTimeout(timer);
  }, [draft, value]);
  const [year, month, day] = draft.slice(0, 10).split('-').map(Number);
  const selected = new TZDate(year!, month! - 1, day!, OTTAWA);
  const date = draft.slice(0, 10);
  const time = draft.slice(11, 16);

  return (
    <div className="time-input">
      <span id={`${id}-label`} className="time-input-label">
        {copy.dateAndTime}
      </span>
      <button id={`${id}-button`} type="button" className="date-time-button" popoverTarget={`${id}-popover`} aria-labelledby={`${id}-label ${id}-button`}>
        {dateAndClock(draft, language)}
      </button>
      <div id={`${id}-popover`} popover="auto" role="dialog" aria-labelledby={`${id}-label`} className="date-time-popover">
        <DayPicker
          mode="single"
          required
          timeZone={OTTAWA}
          locale={CALENDAR_LOCALE[language]}
          selected={selected}
          defaultMonth={selected}
          onSelect={(picked) => setDraft(`${ottawaNow(picked.getTime()).slice(0, 10)}T${time}`)}
        />
        <label className="time-field">
          {copy.time}
          <input type="time" value={time} onChange={(event) => event.target.value && setDraft(`${date}T${event.target.value}`)} />
        </label>
      </div>
    </div>
  );
}
