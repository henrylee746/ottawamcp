'use client';

import type { Language } from '../language.ts';
import { BICYCLE_PATH, CYCLE_MARK_SIZE } from '../park-and-cycle-mark.ts';
import type { LotWithStatus, ParkAndCycleState } from '../use-park-and-cycle.ts';
import { type Inspected, Loading, Panel, type PanelProps } from './inspector.tsx';
import { useCopy } from './locale.tsx';
import { Problem } from './problem.tsx';

const WINTER_PAGE: Record<Language, string> = {
  en: 'https://ncc-ccn.gc.ca/places/winter-parking-lots',
  fr: 'https://ccn-ncc.gc.ca/endroits/stationnements-ouverts-hiver',
};

export function CycleMark({ outlined = false }: { outlined?: boolean }) {
  const middle = CYCLE_MARK_SIZE / 2;
  return (
    <svg className={outlined ? 'cycle-mark cycle-mark-outlined' : 'cycle-mark'} viewBox={`0 0 ${CYCLE_MARK_SIZE} ${CYCLE_MARK_SIZE}`} aria-hidden="true" focusable="false">
      <circle cx={middle} cy={middle} r={middle - 1} />
      <path d={BICYCLE_PATH} />
    </svg>
  );
}

export function ParkAndCycleList({ lots, onInspect }: { lots: ParkAndCycleState; onInspect: (thing: Inspected) => void }) {
  const { language, copy } = useCopy();
  const text = copy.parkAndCycle;
  return (
    <details className="more">
      <summary>
        {text.lots}
        {lots.status === 'ready' && ` (${lots.lots.length})`}
      </summary>
      {lots.status === 'loading' && <Loading label={text.loading} />}
      {lots.status === 'failed' && <Problem error={lots.error} retry={lots.retry} message={lots.error.code === 'UPSTREAM_UNAVAILABLE' ? text.unavailable : undefined} />}
      {lots.status === 'ready' && (
        <ul className="things">
          {lots.lots.map((lot) => (
            <li key={lot.id}>
              <button type="button" onClick={() => onInspect({ kind: 'park-and-cycle', id: lot.id })}>
                <CycleMark outlined={lot.status === 'summer-closed'} />
                <span>
                  {lot.name[language]}
                  <span className="quiet">, {text.shortStatus[lot.status]}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

type Move = (place: { readonly latitude: number; readonly longitude: number }) => void;

export function ParkAndCycleDetails({ lot, onStart, onEnd, ...shared }: PanelProps & { lot: LotWithStatus; onStart: Move; onEnd: Move }) {
  const { language, copy } = useCopy();
  const text = copy.parkAndCycle;
  return (
    <Panel title={lot.name[language]} {...shared}>
      <p className="quiet">{text.kind}</p>
      <div className="buttons">
        <button type="button" onClick={() => onStart(lot)}>
          {copy.startHere}
        </button>
        <button type="button" onClick={() => onEnd(lot)}>
          {copy.goHere}
        </button>
      </div>
      <p>{text.status[lot.status]}</p>
      <dl>
        <div>
          <dt>{copy.spaces}</dt>
          <dd>{lot.capacity ?? copy.unknown}</dd>
        </div>
      </dl>
      <p>{lot.paid === null ? text.feeUnknown : lot.paid ? text.paid : text.noFeeListed}</p>
      <p className="note">{text.checkSigns}</p>
      <p>
        <a href={WINTER_PAGE[language]}>{text.winterPage}</a>
      </p>
    </Panel>
  );
}
