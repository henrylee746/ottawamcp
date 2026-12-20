'use client';

import { useId } from 'react';
import { MODE_CHOICES, type ModeChoice } from '../trip-url.ts';
import { useCopy } from './locale.tsx';

/** How the rider travels: transit mode and whether to add a Park & Ride option. */
export function WalkField({
  mode,
  parkAndRide,
  onChange,
}: {
  mode: ModeChoice | null;
  parkAndRide: boolean;
  onChange: (change: { mode?: ModeChoice | null; parkAndRide?: boolean }) => void;
}) {
  const { copy } = useCopy();
  const modeId = useId();
  const modeChoices = [
    { value: null, label: copy.travelModes.all },
    { value: MODE_CHOICES[0], label: copy.travelModes['o-train'] },
    { value: MODE_CHOICES[1], label: copy.travelModes.bus },
  ] as const;
  return (
    <>
      <fieldset className="walk-limit">
        <legend>{copy.travelMode}</legend>
        <div className="modes">
          {modeChoices.map((choice) => (
            <label key={choice.value ?? 'all'}>
              <input type="radio" className="visually-hidden" name={modeId} checked={mode === choice.value} onChange={() => onChange({ mode: choice.value })} />
              {choice.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={parkAndRide} onChange={() => onChange({ parkAndRide: !parkAndRide })} />
        {copy.addParkAndRide}
      </label>
    </>
  );
}
