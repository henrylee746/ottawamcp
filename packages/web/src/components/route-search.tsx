'use client';

import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { postTool } from '../tools/client.ts';
import { usePendingPush } from './pending-navigation.tsx';
import { SearchBox } from './search-box.tsx';

type Agency = 'oc-transpo' | 'sto';
type Match = { readonly route: string; readonly agency: Agency; readonly name: string; readonly mode: string };

export function RouteSearch({ language, route, agency, date }: { language: Language; route: string | null; agency: Agency; date: string | null }) {
  const copy = COPY[language];
  const { push, spinner } = usePendingPush();

  async function search(query: string, signal: AbortSignal) {
    const reply = (await (await postTool('find_route', { query, limit: 12 }, signal)).json()) as { ok?: boolean; answer?: { routes?: Match[] } };
    const matches = reply.ok ? (reply.answer?.routes ?? []) : [];
    return matches.length === 0 ? { matches, note: copy.noRoutesFound } : { matches };
  }

  function show(next: string, of: Agency) {
    const params = new URLSearchParams({ route: next });
    if (of === 'sto') params.set('agency', 'sto');
    if (date) params.set('date', date);
    push(`/${language}/routes?${params}`);
  }
  function choose(match: Match, settle: (text: string) => void) {
    settle(match.route);
    show(match.route, match.agency);
  }

  return (
    <>
      <SearchBox<Match>
        chosen={route}
        minLength={1}
        search={search}
        label={copy.routeQuery}
        submitLabel={copy.showRoute}
        input={{ placeholder: copy.routeQueryPlaceholder }}
        hint={(note) => ({ text: note ?? copy.routeQueryHint })}
        onSubmit={(query, matches, settle) => {
          if (!query) return;
          const exact = matches.find((match) => match.route === query && match.agency === agency) ?? matches.find((match) => match.route === query);
          if (exact) choose(exact, settle);
          else show(query, agency);
        }}
        onPick={choose}
        option={(match) => ({
          key: `${match.agency}\0${match.route}\0${match.name}`,
          text: (
            <>
              {match.agency === 'sto' ? `${copy.stoRoute} ` : ''}
              {match.route} {match.name}
            </>
          ),
        })}
      />
      {spinner}
    </>
  );
}
