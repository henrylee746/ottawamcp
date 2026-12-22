'use client';

import type { ReactNode } from 'react';
import type { ToolState } from '../tools/client.ts';
import type { ParkAndCycleState } from '../use-park-and-cycle.ts';
import { Loading, type Inspected } from './inspector.tsx';
import { useCopy } from './locale.tsx';
import { CycleMark } from './park-and-cycle.tsx';
import { Problem } from './problem.tsx';

/** Everything the map shows about the city, for riders who cannot use or see the map. */
export function CityLists({
  events,
  lots,
  parkAndCycle,
  onInspect,
}: {
  events: ToolState<'road_events'>;
  lots: ToolState<'park_and_ride'>;
  parkAndCycle: ParkAndCycleState;
  onInspect: (thing: Inspected) => void;
}) {
  const { language, copy } = useCopy();
  const text = copy.parkAndCycle;
  return (
    <>
      <Things label={copy.roadEvents} loading={copy.loadingEvents} state={events} things={events.status === 'ready' ? events.answer.events : []} onOpen={(id) => onInspect({ kind: 'event', id })}>
        {(event) => (
          <>
            <span className={event.timing === 'not_in_effect' ? 'diamond diamond-outlined' : 'diamond'} aria-hidden="true" />
            <span>
              {event.headline}
              {event.timing === 'not_in_effect' && <span className="quiet">, {copy.timingNow.not_in_effect.toLocaleLowerCase()}</span>}
            </span>
          </>
        )}
      </Things>
      <Things label={copy.lots} loading={copy.loadingLots} state={lots} things={lots.status === 'ready' ? lots.answer.lots : []} onOpen={(id) => onInspect({ kind: 'lot', id })}>
        {(lot) => (
          <>
            <span className="lot-mark" aria-hidden="true">
              P
            </span>
            <span>
              {lot.name}
              {lot.capacity !== null && <span className="quiet">, {copy.capacity(lot.capacity)}</span>}
            </span>
          </>
        )}
      </Things>
      <Things label={text.lots} loading={text.loading} unavailable={text.unavailable} state={parkAndCycle} things={parkAndCycle.status === 'ready' ? parkAndCycle.lots : []} onOpen={(id) => onInspect({ kind: 'park-and-cycle', id })}>
        {(lot) => (
          <>
            <CycleMark outlined={lot.status === 'summer-closed'} />
            <span>
              {lot.name[language]}
              <span className="quiet">, {text.shortStatus[lot.status]}</span>
            </span>
          </>
        )}
      </Things>
    </>
  );
}

function Things<T extends { readonly id: number }>({
  label,
  loading,
  unavailable,
  state,
  things,
  onOpen,
  children,
}: {
  label: string;
  loading: string;
  /** Said instead of the usual text when the source of the list does not answer. */
  unavailable?: string;
  state: ToolState<'road_events'> | ToolState<'park_and_ride'> | ParkAndCycleState;
  things: readonly T[];
  onOpen: (id: number) => void;
  children: (thing: T) => ReactNode;
}) {
  return (
    <details className="more">
      <summary>
        {label}
        {state.status === 'ready' && ` (${things.length})`}
      </summary>
      {state.status === 'loading' && <Loading label={loading} />}
      {state.status === 'failed' && <Problem error={state.error} retry={state.retry} message={state.error.code === 'UPSTREAM_UNAVAILABLE' ? unavailable : undefined} />}
      {state.status === 'ready' && (
        <ul className="things">
          {things.map((thing) => (
            <li key={thing.id}>
              <button type="button" onClick={() => onOpen(thing.id)}>
                {children(thing)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
