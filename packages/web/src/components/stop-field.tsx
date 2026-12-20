'use client';

import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  type FoundPlace,
  type FoundStop,
  groupSuggestions,
  looksLikeAddress,
  type Picked,
  shouldSearchPlaces,
} from '../place-search.ts';
import { browserStore, readRecent, recentKey, remember, writeRecent } from '../recent-places.ts';
import { stopName } from '../stop-name.ts';
import { useTool } from '../tools/client.ts';
import { useCopy } from './locale.tsx';
import { Problem } from './problem.tsx';

export type PickedPlace = Picked;
export type { FoundPlace, FoundStop };

const STOP_DEBOUNCE_MS = 180;
const PLACE_DEBOUNCE_MS = 320;
const ROUTES_SHOWN = 6;

type Props = {
  label: string;
  /** What the field shows while the rider is not typing. */
  value: string;
  action: ReactNode;
  onPick: (picked: PickedPlace) => void;
  onClear: () => void;
};

export function StopField({ label, value, action, onPick, onClear }: Props) {
  const { language, copy } = useCopy();
  const id = useId();
  const field = useRef<HTMLDivElement>(null);
  /** What the rider has typed, or null when the field shows its value. */
  const [draft, setDraft] = useState<string | null>(null);
  const [stopQuery, setStopQuery] = useState('');
  const [placeQuery, setPlaceQuery] = useState('');
  const [active, setActive] = useState(-1);
  /** Enter was pressed before the results for the typed text arrived. */
  const [pickFirst, setPickFirst] = useState(false);
  /** The places chosen before, read when the field is focused so that the two fields agree. */
  const [recent, setRecent] = useState<readonly Picked[]>([]);
  const [focused, setFocused] = useState(false);

  const typed = draft?.trim() ?? '';
  const wantsPlaces = shouldSearchPlaces(typed);
  useEffect(() => {
    const stopTimer = setTimeout(() => setStopQuery(typed), typed === '' ? 0 : STOP_DEBOUNCE_MS);
    const placeTarget = wantsPlaces ? typed : '';
    const placeTimer = setTimeout(() => setPlaceQuery(placeTarget), placeTarget === '' ? 0 : PLACE_DEBOUNCE_MS);
    return () => {
      clearTimeout(stopTimer);
      clearTimeout(placeTimer);
    };
  }, [typed, wantsPlaces]);

  const stopSearch = useTool('find_stop', typed !== '' && stopQuery === typed ? { query: stopQuery, limit: 5 } : null);
  const placeSearch = useTool('find_place', wantsPlaces && placeQuery === typed ? { query: placeQuery, language, limit: 5 } : null);

  const stopsSettled = stopQuery === typed && (stopSearch.status === 'ready' || stopSearch.status === 'failed');
  const placesSettled = !wantsPlaces || (placeQuery === typed && (placeSearch.status === 'ready' || placeSearch.status === 'failed'));
  const allSettled = stopsSettled && placesSettled;

  const stops = useMemo(
    () => (stopQuery === typed && stopSearch.status === 'ready' ? stopSearch.answer.stops : []),
    [stopQuery, typed, stopSearch],
  );
  const places = useMemo(
    () => (wantsPlaces && placeQuery === typed && placeSearch.status === 'ready' ? placeSearch.answer.places : []),
    [wantsPlaces, placeQuery, typed, placeSearch],
  );
  const { groups, items } = useMemo(() => groupSuggestions(typed, stops, places), [typed, stops, places]);
  const indexByItem = useMemo(() => new Map(items.map((item, i) => [item, i])), [items]);
  const open = typed !== '';
  const recentOpen = focused && !open && recent.length > 0;
  const choices: readonly Picked[] = open ? items : recentOpen ? recent : [];

  function finish() {
    setDraft(null);
    setActive(-1);
    setPickFirst(false);
    setFocused(false);
  }
  function pick(picked: PickedPlace) {
    const store = browserStore();
    writeRecent(store, remember(readRecent(store), picked));
    finish();
    onPick(picked);
  }
  function clearRecent() {
    writeRecent(browserStore(), []);
    setRecent([]);
  }

  const canAutoPick = looksLikeAddress(typed) ? allSettled : stops.length > 0 ? stopsSettled : allSettled;
  const first = items[0];
  useEffect(() => {
    if (!pickFirst || !canAutoPick) return;
    if (first) pick(first);
    else setPickFirst(false);
  });

  useEffect(() => {
    // On a phone the list needs the room the map takes, so the open field moves to the top.
    if ((open || recentOpen) && matchMedia('(max-width: 899px)').matches) field.current?.scrollIntoView({ block: 'start' });
  }, [open, recentOpen]);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || !(open || recentOpen)) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (choices.length === 0) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      // One extra position, before the first result, is the text itself.
      setActive(((active + 1 + step + choices.length + 1) % (choices.length + 1)) - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      // Recent places wait to be chosen. Only typed text is picked for the rider.
      const chosen = active >= 0 ? choices[active] : open && canAutoPick ? items[0] : undefined;
      if (chosen) pick(chosen);
      else if (open) setPickFirst(!canAutoPick);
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
        aria-expanded={open || recentOpen}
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
        onFocus={(event) => {
          event.target.select();
          setRecent(readRecent(browserStore()));
          setFocused(true);
        }}
        onChange={(event) => {
          setDraft(event.target.value);
          setActive(-1);
          setPickFirst(false);
        }}
        onKeyDown={onKeyDown}
        onBlur={onBlur}
      />
      <div className="suggestions" hidden={!open && !recentOpen} onMouseDown={(event) => event.preventDefault()}>
        <ul id={`${id}-list`} role="listbox" aria-label={label}>
          {open &&
            groups.flatMap((group) => [
              <li key={group.kind} role="presentation" className="suggestion-group">
                {group.kind === 'stops' ? copy.stopsGroup : copy.placesGroup}
              </li>,
              ...group.items.map((item) => {
                const index = indexByItem.get(item) ?? -1;
                if (item.kind === 'stop') {
                  const { stop } = item;
                  return (
                    <li
                      key={`stop-${stop.stop_code}`}
                      id={optionId(index)}
                      role="option"
                      aria-selected={index === active}
                      onClick={() => pick(item)}
                    >
                      <span className="suggestion-name">{stopName(stop.name, language)}</span>
                      <span className="suggestion-code">{stop.stop_code}</span>
                      <span className="suggestion-routes">
                        {routeSummary(stop, copy)}
                        {stop.wheelchair_boarding !== 'unknown' && `, ${copy.stopAccess[stop.wheelchair_boarding]}`}
                      </span>
                    </li>
                  );
                }
                const { place } = item;
                return (
                  <li
                    key={`place-${index}-${place.latitude}-${place.longitude}`}
                    id={optionId(index)}
                    role="option"
                    aria-selected={index === active}
                    onClick={() => pick(item)}
                  >
                    <span className="suggestion-name">{place.name}</span>
                    {place.address && <span className="suggestion-address">{place.address}</span>}
                  </li>
                );
              }),
            ])}
          {recentOpen && [
            <li key="recent" role="presentation" className="suggestion-group">
              {copy.recentPlaces}
            </li>,
            ...recent.map((item, index) => (
              <li key={recentKey(item)} id={optionId(index)} role="option" aria-selected={index === active} onClick={() => pick(item)}>
                {item.kind === 'stop' ? (
                  <>
                    <span className="suggestion-name">{stopName(item.stop.name, language)}</span>
                    <span className="suggestion-code">{item.stop.stop_code}</span>
                  </>
                ) : (
                  <>
                    <span className="suggestion-name">{item.place.name}</span>
                    {item.place.address && <span className="suggestion-address">{item.place.address}</span>}
                  </>
                )}
              </li>
            )),
          ]}
        </ul>
        {recentOpen && (
          <button type="button" className="text-button suggestion-clear" onClick={clearRecent}>
            {copy.clearRecent}
          </button>
        )}
        {open && !stopsSettled && items.length === 0 && <p>{copy.searching}</p>}
        {open && stopsSettled && wantsPlaces && !placesSettled && <p className="quiet">{copy.searchingPlaces}</p>}
        {open && allSettled && items.length === 0 && stopSearch.status !== 'failed' && <p>{copy.noStops}</p>}
        {open && stopSearch.status === 'failed' && items.length === 0 && (
          <Problem error={stopSearch.error} retry={stopSearch.retry} />
        )}
        {open && wantsPlaces && placeQuery === typed && placeSearch.status === 'failed' && (
          <p className="quiet">{copy.placesUnavailable}</p>
        )}
      </div>
      <p className="visually-hidden" role="status">
        {open && allSettled ? (items.length === 0 ? copy.noStops : copy.resultsFound(items.length)) : recentOpen ? copy.resultsFound(recent.length) : ''}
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
