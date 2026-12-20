'use client';

import { useId } from 'react';
import { EXCLUDE_CHOICES, MODE_CHOICES, type ExcludeChoice, type ModeChoice } from '../trip-url.ts';
import { useCopy } from './locale.tsx';

/** How the rider travels: transit mode, kinds of service to leave out, biking, and whether to add a Park & Ride option. */
export function WalkField({
  mode,
  exclude,
  bike,
  parkAndRide,
  onChange,
}: {
  mode: ModeChoice | null;
  exclude: readonly ExcludeChoice[];
  bike: boolean;
  parkAndRide: boolean;
  onChange: (change: { mode?: ModeChoice | null; exclude?: ExcludeChoice[]; bike?: boolean; parkAndRide?: boolean }) => void;
}) {
  const { copy } = useCopy();
  const modeId = useId();
  const modeChoices = [
    { value: null, label: copy.travelModes.all },
    { value: MODE_CHOICES[0], label: copy.travelModes['o-train'] },
    { value: MODE_CHOICES[1], label: copy.travelModes.bus },
  ] as const;
  const toggle = (choice: ExcludeChoice) =>
    onChange({ exclude: EXCLUDE_CHOICES.filter((other) => (other === choice ? !exclude.includes(other) : exclude.includes(other))) });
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
      <fieldset className="leave-out">
        <legend>{copy.leaveOut}</legend>
        {EXCLUDE_CHOICES.map((choice) => (
          <label key={choice} className="check">
            <input type="checkbox" checked={exclude.includes(choice)} onChange={() => toggle(choice)} />
            {copy.leaveOutChoices[choice]}
          </label>
        ))}
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={bike} onChange={() => onChange({ bike: !bike })} />
        {copy.bikeAccess}
      </label>
      <label className="check">
        <input type="checkbox" checked={parkAndRide} onChange={() => onChange({ parkAndRide: !parkAndRide })} />
        {copy.addParkAndRide}
      </label>
    </>
  );
}
