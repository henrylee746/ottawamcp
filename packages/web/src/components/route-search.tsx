'use client';

import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';

type Match = { readonly route: string; readonly agency: 'oc-transpo' | 'sto'; readonly name: string; readonly mode: string };

export function RouteSearch({
  language,
  route,
  agency,
  date,
}: {
  language: Language;
  route: string | null;
  agency: 'oc-transpo' | 'sto';
  date: string | null;
}) {
  const copy = COPY[language];
  const router = useRouter();
  const listId = useId();
  const [value, setValue] = useState(route ?? '');
  const [matches, setMatches] = useState<readonly Match[]>([]);
  const [open, setOpen] = useState(false);
  const [empty, setEmpty] = useState(false);

  useEffect(() => {
    setValue(route ?? '');
  }, [route]);

  useEffect(() => {
    if (!open) return;
    const query = value.trim();
    if (query.length < 1) {
      setMatches([]);
      setEmpty(false);
      return;
    }
    const controller = new AbortController();
    let active = true;
    const handle = window.setTimeout(() => {
      void fetch('/api/tools', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tool: 'find_route', arguments: { query, limit: 12 } }),
        signal: controller.signal,
      })
        .then(async (response) => (await response.json()) as { ok?: boolean; answer?: { routes?: Match[] } })
        .then((reply) => {
          if (!active || controller.signal.aborted) return;
          const found = reply.ok ? (reply.answer?.routes ?? []) : [];
          setMatches(found);
          setEmpty(found.length === 0);
        })
        .catch(() => {
          if (active && !controller.signal.aborted) {
            setMatches([]);
            setEmpty(false);
          }
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(handle);
      controller.abort();
    };
  }, [open, value]);

  function choose(next: Match) {
    setOpen(false);
    setValue(next.route);
    const params = new URLSearchParams({ route: next.route });
    if (next.agency === 'sto') params.set('agency', 'sto');
    if (date) params.set('date', date);
    router.push(`/${language}/routes?${params}`);
  }

  return (
    <div className="stop-search">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const query = value.trim();
          if (!query) return;
          const exact = matches.find((match) => match.route === query && match.agency === agency) ?? matches.find((match) => match.route === query);
          if (exact) choose(exact);
          else {
            const params = new URLSearchParams({ route: query });
            if (agency === 'sto') params.set('agency', 'sto');
            if (date) params.set('date', date);
            router.push(`/${language}/routes?${params}`);
          }
        }}
      >
        <label htmlFor={`${listId}-input`}>{copy.routeQuery}</label>
        <input
          id={`${listId}-input`}
          role="combobox"
          aria-expanded={open && matches.length > 0}
          aria-controls={listId}
          aria-describedby={`${listId}-hint`}
          autoComplete="off"
          placeholder={copy.routeQueryPlaceholder}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setOpen(true);
          }}
          onFocus={(event) => {
            event.target.select();
            setOpen(true);
          }}
          onMouseDown={(event) => {
            // The mouseup of the click that focuses the field would drop the selection.
            if (document.activeElement === event.currentTarget) return;
            event.preventDefault();
            event.currentTarget.focus();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setOpen(false);
          }}
        />
        <button type="submit">{copy.showRoute}</button>
      </form>
      <p id={`${listId}-hint`} className="stop-hint">
        {empty ? copy.noRoutesFound : copy.routeQueryHint}
      </p>
      {open && matches.length > 0 && (
        <ul id={listId} role="listbox">
          {matches.map((match) => (
            <li key={`${match.agency}\0${match.route}\0${match.name}`} role="presentation">
              <button type="button" role="option" onClick={() => choose(match)}>
                {match.agency === 'sto' ? `${copy.stoRoute} ` : ''}
                {match.route} {match.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
