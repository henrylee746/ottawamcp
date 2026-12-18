'use client';

import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';

type Match = { readonly stop_code: string; readonly name: string };

/** Two digits cover dozens of stop codes, so the list waits for a third. */
const SHOW_LIMIT = 12;

export function StopSearch({ language, stop }: { language: Language; stop: string | null }) {
  const copy = COPY[language];
  const router = useRouter();
  const listId = useId();
  const [value, setValue] = useState(stop ?? '');
  const [matches, setMatches] = useState<readonly Match[]>([]);
  const [tooMany, setTooMany] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setValue(stop ?? '');
  }, [stop]);

  useEffect(() => {
    if (!open) return;
    const query = value.trim();
    const digits = /^\d+$/.test(query);
    if (query.length < 2 || (digits && query.length < 2)) {
      setMatches([]);
      setTooMany(false);
      return;
    }
    const handle = window.setTimeout(() => {
      void fetch('/api/tools', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tool: 'find_stop', arguments: { query, limit: SHOW_LIMIT + 1 } }),
      })
        .then((response) => response.json())
        .then((reply: { ok?: boolean; answer?: { stops?: Match[] } }) => {
          const found = reply.ok ? (reply.answer?.stops ?? []) : [];
          if (digits && query.length < 3 && found.length > SHOW_LIMIT) {
            setMatches([]);
            setTooMany(true);
            return;
          }
          setTooMany(false);
          setMatches(found.slice(0, SHOW_LIMIT));
        })
        .catch(() => {
          setMatches([]);
          setTooMany(false);
        });
    }, 200);
    return () => window.clearTimeout(handle);
  }, [open, value]);

  return (
    <div className="stop-search">
      <form action={`/${language}/departures`}>
        <label htmlFor={`${listId}-input`}>{copy.stopCode}</label>
        <input
          id={`${listId}-input`}
          name="stop"
          role="combobox"
          aria-expanded={open && matches.length > 0}
          aria-controls={listId}
          aria-describedby={`${listId}-hint`}
          inputMode="text"
          autoComplete="off"
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
        />
        <button type="submit">{copy.showStop}</button>
      </form>
      <p id={`${listId}-hint`} className="stop-hint">
        {tooMany ? copy.stopKeepTyping : copy.stopCodeHint}
      </p>
      {open && matches.length > 0 && (
        <ul id={listId} role="listbox">
          {matches.map((match) => (
            <li key={match.stop_code} role="presentation">
              <button
                type="button"
                role="option"
                onClick={() => {
                  setOpen(false);
                  setValue(match.stop_code);
                  router.push(`/${language}/departures?stop=${match.stop_code}`);
                }}
              >
                {match.stop_code} {match.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
