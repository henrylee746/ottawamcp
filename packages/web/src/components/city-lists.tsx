'use client';

import type { ToolState } from '../tools/client.ts';
import type { ParkAndCycleState } from '../use-park-and-cycle.ts';
import { Loading, type Inspected } from './inspector.tsx';
import { useCopy } from './locale.tsx';
import { ParkAndCycleList } from './park-and-cycle.tsx';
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
  const { copy } = useCopy();
  return (
    <>
      <details className="more">
        <summary>
          {copy.roadEvents}
          {events.status === 'ready' && ` (${events.answer.events.length})`}
        </summary>
        {events.status === 'loading' && <Loading label={copy.loadingEvents} />}
        {events.status === 'failed' && <Problem error={events.error} retry={events.retry} />}
        {events.status === 'ready' && (
          <ul className="things">
            {events.answer.events.map((event) => (
              <li key={event.id}>
                <button type="button" onClick={() => onInspect({ kind: 'event', id: event.id })}>
                  <span className={event.timing === 'not_in_effect' ? 'diamond diamond-outlined' : 'diamond'} aria-hidden="true" />
                  <span>
                    {event.headline}
                    {event.timing === 'not_in_effect' && <span className="quiet">, {copy.timingNow.not_in_effect.toLocaleLowerCase()}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>
      <details className="more">
        <summary>
          {copy.lots}
          {lots.status === 'ready' && ` (${lots.answer.lots.length})`}
        </summary>
        {lots.status === 'loading' && <Loading label={copy.loadingLots} />}
        {lots.status === 'failed' && <Problem error={lots.error} retry={lots.retry} />}
        {lots.status === 'ready' && (
          <ul className="things">
            {lots.answer.lots.map((lot) => (
              <li key={lot.id}>
                <button type="button" onClick={() => onInspect({ kind: 'lot', id: lot.id })}>
                  <span className="lot-mark" aria-hidden="true">
                    P
                  </span>
                  <span>
                    {lot.name}
                    {lot.capacity !== null && <span className="quiet">, {copy.capacity(lot.capacity)}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </details>
      <ParkAndCycleList lots={parkAndCycle} onInspect={onInspect} />
    </>
  );
}
