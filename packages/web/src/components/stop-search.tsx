'use client';

import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { filterStopsForRoute } from '../reliability-view.ts';
import { postTool } from '../tools/client.ts';
import { usePendingPush } from './pending-navigation.tsx';
import { type Found, SearchBox } from './search-box.tsx';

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
  const { push, spinner } = usePendingPush();

  async function search(query: string, signal: AbortSignal): Promise<Found<Match>> {
    const response = await postTool('find_stop', { query, limit: route === null ? SHOW_LIMIT + 1 : ROUTE_LIMIT }, signal);
    const reply = (await response.json().catch(() => ({}))) as { ok?: boolean; answer?: { stops?: Match[] }; error?: { code?: string } };
    if (response.status === 429 || reply.error?.code === 'RATE_LIMITED') return { matches: [], note: 'rate-limited' };
    const all = reply.ok ? (reply.answer?.stops ?? []) : [];
    const found = route === null ? all : filterStopsForRoute(all, route);
    const truncated = route !== null && all.length === ROUTE_LIMIT && found.length === 0;
    if (truncated || (/^\d{2}$/.test(query) && found.length > SHOW_LIMIT)) return { matches: [], note: 'too-many' };
    if (route !== null && all.length > 0 && found.length === 0) return { matches: [], note: 'not-on-route' };
    return { matches: found.slice(0, SHOW_LIMIT) };
  }

  function choose(code: string, settle: (text: string) => void) {
    settle(code);
    if (onSelect) onSelect(code);
    else push(`/${language}/departures?stop=${code}`);
  }

  return (
    <>
      <SearchBox<Match>
        chosen={stop}
        scope={route}
        minLength={2}
        search={search}
        label={label ?? copy.stopCode}
        submitLabel={copy.showStop}
        action={`/${language}/departures`}
        input={{ name: 'stop', inputMode: 'text' }}
        hint={(note) => ({
          text: note === 'rate-limited' ? copy.errors.RATE_LIMITED : note === 'too-many' ? copy.stopKeepTyping : ((note === 'not-on-route' && noRouteMatchText) || (hint ?? copy.stopCodeHint)),
          live: route !== null || note === 'rate-limited',
        })}
        onSubmit={(query, matches, settle) => {
          const code = /^\d{4}$/.test(query) ? query : onSelect ? undefined : matches[0]?.stop_code;
          if (code) choose(code, settle);
        }}
        onPick={(match, settle) => choose(match.stop_code, settle)}
        option={(match) => ({
          key: match.stop_code,
          text: (
            <>
              {match.stop_code} {match.name}
            </>
          ),
        })}
        extra={(settle) =>
          onSelect &&
          clearLabel &&
          stop !== null && (
            <button
              type="button"
              className="stop-clear"
              onClick={() => {
                settle('');
                onSelect(null);
              }}
            >
              {clearLabel}
            </button>
          )
        }
      />
      {spinner}
    </>
  );
}
