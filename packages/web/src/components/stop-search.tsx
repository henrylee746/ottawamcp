'use client';

import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { filterStopsForRoute } from '../reliability-view.ts';

type Match = { readonly stop_code: string; readonly name: string; readonly routes: readonly { readonly route: string; readonly mode: string }[] };

/** Two digits cover dozens of stop codes, so the list waits for a third. */
const SHOW_LIMIT = 12;
/** The most find_stop returns, so that a route filter still has stops left. */
const ROUTE_LIMIT = 25;

type Props = {
  language: Language;
  stop: string | null;
  /** Lists only the stops this bus route serves. */
  route?: string | null;
  /** Called with the chosen stop code, or null for the clear button, instead of opening the departures page. */
  onSelect?: (stopCode: string | null) => void;
  label?: string;
  hint?: string;
  /** Shown as a button that calls `onSelect(null)` while a stop is chosen. */
  clearLabel?: string;
  noRouteMatchText?: string;
};

export function StopSearch({ language, stop, route = null, onSelect, label, hint, clearLabel, noRouteMatchText }: Props) {
  const copy = COPY[language];
  const router = useRouter();
  const listId = useId();
  const [value, setValue] = useState(stop ?? '');
  const [matches, setMatches] = useState<readonly Match[]>([]);
  const [tooMany, setTooMany] = useState(false);
  const [noRouteMatch, setNoRouteMatch] = useState(false);
  const [rateLimited, setRateLimited] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setValue(stop ?? '');
  }, [stop]);

  useEffect(() => {
    if (!open) return;
    const query = value.trim();
    const digits = /^\d+$/.test(query);
    const reset = () => {
      setMatches([]);
      setTooMany(false);
      setNoRouteMatch(false);
      setRateLimited(false);
    };
    if (query.length < 2 || (digits && query.length < 2)) {
      reset();
      return;
    }
    const controller = new AbortController();
    let active = true;
    const handle = window.setTimeout(() => {
      void fetch('/api/tools', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ tool: 'find_stop', arguments: { query, limit: route === null ? SHOW_LIMIT + 1 : ROUTE_LIMIT } }),
        signal: controller.signal,
      })
        .then(async (response) => ({
          status: response.status,
          reply: (await response.json().catch(() => ({}))) as { ok?: boolean; answer?: { stops?: Match[] }; error?: { code?: string } },
        }))
        .then(({ status, reply }) => {
          if (!active || controller.signal.aborted) return;
          if (status === 429 || reply.error?.code === 'RATE_LIMITED') {
            setMatches([]);
            setTooMany(false);
            setNoRouteMatch(false);
            setRateLimited(true);
            return;
          }
          setRateLimited(false);
          const all = reply.ok ? (reply.answer?.stops ?? []) : [];
          const found = route === null ? all : filterStopsForRoute(all, route);
          const truncated = route !== null && all.length === ROUTE_LIMIT && found.length === 0;
          setNoRouteMatch(route !== null && all.length > 0 && !truncated && found.length === 0);
          if (truncated || (digits && query.length < 3 && found.length > SHOW_LIMIT)) {
            setMatches([]);
            setTooMany(true);
            return;
          }
          setTooMany(false);
          setMatches(found.slice(0, SHOW_LIMIT));
        })
        .catch(() => {
          if (active && !controller.signal.aborted) reset();
        });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(handle);
      controller.abort();
    };
  }, [open, value, route]);

  function choose(code: string) {
    setOpen(false);
    setValue(code);
    if (onSelect) onSelect(code);
    else router.push(`/${language}/departures?stop=${code}`);
  }

  const hintText = rateLimited
    ? copy.errors.RATE_LIMITED
    : tooMany
      ? copy.stopKeepTyping
      : noRouteMatch && noRouteMatchText
        ? noRouteMatchText
        : (hint ?? copy.stopCodeHint);

  return (
    <div className="stop-search">
      <form
        action={`/${language}/departures`}
        onSubmit={(event) => {
          event.preventDefault();
          const query = value.trim();
          const code = /^\d{4}$/.test(query) ? query : onSelect ? undefined : matches[0]?.stop_code;
          if (code) choose(code);
        }}
      >
        <label htmlFor={`${listId}-input`}>{label ?? copy.stopCode}</label>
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
        <button type="submit">{copy.showStop}</button>
        {onSelect && clearLabel && stop !== null && (
          <button
            type="button"
            className="stop-clear"
            onClick={() => {
              setOpen(false);
              setValue('');
              onSelect(null);
            }}
          >
            {clearLabel}
          </button>
        )}
      </form>
      <p id={`${listId}-hint`} className="stop-hint" aria-live={route !== null || rateLimited ? 'polite' : undefined}>
        {hintText}
      </p>
      {open && matches.length > 0 && (
        <ul id={listId} role="listbox">
          {matches.map((match) => (
            <li key={match.stop_code} role="presentation">
              <button type="button" role="option" onClick={() => choose(match.stop_code)}>
                {match.stop_code} {match.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
