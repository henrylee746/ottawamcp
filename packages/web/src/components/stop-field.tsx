'use client';

import { type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { ToolAnswer } from '../tools/caller.ts';
import { useTool } from '../tools/client.ts';
import { stopName } from '../stop-name.ts';
import { useCopy } from './locale.tsx';
import { Problem } from './problem.tsx';

export type FoundStop = ToolAnswer<'find_stop'>['stops'][number];

const DEBOUNCE_MS = 180;
const ROUTES_SHOWN = 6;

type Props = {
  label: string;
  /** What the field shows while the rider is not typing. */
  value: string;
  action: ReactNode;
  onPick: (stop: FoundStop) => void;
  onClear: () => void;
};

export function StopField({ label, value, action, onPick, onClear }: Props) {
  const { language, copy } = useCopy();
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  /** What the rider has typed, or null when the field shows its value. */
  const [draft, setDraft] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  /** Enter was pressed before the results for the typed text arrived. */
  const [pickFirst, setPickFirst] = useState(false);

  const typed = draft?.trim() ?? '';
  useEffect(() => {
    const timer = setTimeout(() => setQuery(typed), typed === '' ? 0 : DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  const search = useTool('find_stop', typed !== '' && query !== '' ? { query, limit: 8 } : null);
  const current = query === typed && search.status === 'ready';
  const stops = search.status === 'ready' ? search.answer.stops : [];
  const open = typed !== '';

  function finish() {
    setDraft(null);
    setActive(-1);
    setPickFirst(false);
  }
  function pick(stop: FoundStop) {
    finish();
    onPick(stop);
  }

  const first = stops[0];
  useEffect(() => {
    if (!pickFirst || !current) return;
    if (first) pick(first);
    else setPickFirst(false);
  });

  useEffect(() => {
    // On a phone the list needs the room the map takes, so the open field moves to the top.
    if (open && matchMedia('(max-width: 899px)').matches) field.current?.scrollIntoView({ block: 'start' });
  }, [open]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !open) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (stops.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      // One extra position, before the first stop, is the text itself.
      setActive(((active + 1 + step + stops.length + 1) % (stops.length + 1)) - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = current ? stops[Math.max(active, 0)] : undefined;
      if (chosen) pick(chosen);
      else setPickFirst(!current);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      finish();
    }
  }

  function onBlur() {
    if (draft !== null && typed === '') onClear();
    finish();
  }

  const optionId = (index: number) => `${id}-option-${index}`;
  useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, id]);

  return (
    <div className="field" ref={field}>
      <div className="field-head">
        <label htmlFor={id}>{label}</label>
        {action}
      </div>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        placeholder={copy.stopHint}
        value={draft ?? value}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          setDraft(event.target.value);
          setActive(-1);
          setPickFirst(false);
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
      <div className="suggestions" hidden={!open} onMouseDown={(event) => event.preventDefault()}>
        <ul id={`${id}-list`} role="listbox" aria-label={label}>
          {open &&
            stops.map((stop, i) => (
              <li key={stop.stop_code} id={optionId(i)} role="option" aria-selected={i === active} onClick={() => pick(stop)}>
                <span className="suggestion-name">{stopName(stop.name, language)}</span>
                <span className="suggestion-code">{stop.stop_code}</span>
                <span className="suggestion-routes">{routeSummary(stop, copy)}</span>
              </li>
            ))}
        </ul>
        {open && search.status === 'loading' && <p>{copy.searching}</p>}
        {open && current && stops.length === 0 && <p>{copy.noStops}</p>}
        {open && search.status === 'failed' && <Problem error={search.error} retry={search.retry} />}
      </div>
      <p className="visually-hidden" role="status">
        {open && current ? (stops.length === 0 ? copy.noStops : copy.stopsFound(stops.length)) : ''}
      </p>
    </div>
  );
}

function routeSummary(stop: FoundStop, copy: ReturnType<typeof useCopy>['copy']): string {
  if (stop.routes.length === 0) return copy.noRoutes;
  const names = stop.routes.map(({ route, mode }) => (mode === 'o-train' ? `O-Train ${route}` : route));
  const shown = names.slice(0, ROUTES_SHOWN).join(', ');
  return names.length > ROUTES_SHOWN ? copy.moreRoutes(shown, names.length - ROUTES_SHOWN) : shown;
}
