'use client';

import type { Language } from '../language.ts';
import { BICYCLE_PATH, CYCLE_MARK_SIZE } from '../park-and-cycle-mark.ts';
import type { LotWithStatus } from '../use-park-and-cycle.ts';
import { type NamedSpot, Panel, type PanelProps, StartAndEnd } from './inspector.tsx';
import { useCopy } from './locale.tsx';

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

export function ParkAndCycleDetails({ lot, onStart, onEnd, ...shared }: PanelProps & { lot: LotWithStatus; onStart: (lot: NamedSpot) => void; onEnd: (lot: NamedSpot) => void }) {
  const { language, copy } = useCopy();
  const text = copy.parkAndCycle;
  return (
    <Panel title={lot.name[language]} {...shared}>
      <p className="quiet">{text.kind}</p>
      <StartAndEnd onStart={() => onStart(lot)} onEnd={() => onEnd(lot)} />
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
