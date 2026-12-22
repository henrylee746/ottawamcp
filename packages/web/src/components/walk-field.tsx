'use client';

import { useId, useState } from 'react';
import { EXCLUDE_CHOICES, MODE_CHOICES, type ExcludeChoice, type ModeChoice } from '../trip-url.ts';
import { useCopy } from './locale.tsx';

/** How the rider travels: transit mode, kinds of service to leave out, biking, and whether to drive to a lot first. */
export function WalkField({
  mode,
  exclude,
  bike,
  parkAndRide,
  driveThenBike,
  onChange,
}: {
  mode: ModeChoice | null;
  exclude: readonly ExcludeChoice[];
  bike: boolean;
  parkAndRide: boolean;
  driveThenBike: boolean;
  onChange: (change: { mode?: ModeChoice | null; exclude?: ExcludeChoice[]; bike?: boolean; parkAndRide?: boolean; driveThenBike?: boolean }) => void;
}) {
  const { copy } = useCopy();
  const modeId = useId();
  const [excludeOpen, setExcludeOpen] = useState(() => exclude.length > 0);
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
      <details
        className="leave-out-drawer"
        open={excludeOpen}
        onToggle={(event) => setExcludeOpen(event.currentTarget.open)}
      >
        <summary className="leave-out-summary">
          <span>{copy.leaveOut}</span>
          {exclude.length > 0 && <span className="leave-out-count">{exclude.length}</span>}
        </summary>
        <fieldset className="leave-out">
          <legend className="visually-hidden">{copy.leaveOut}</legend>
          {EXCLUDE_CHOICES.map((choice) => (
            <label key={choice} className="check">
              <input type="checkbox" checked={exclude.includes(choice)} onChange={() => toggle(choice)} />
              {copy.leaveOutChoices[choice]}
            </label>
          ))}
        </fieldset>
      </details>
      <label className="check">
        <input type="checkbox" checked={bike} onChange={() => onChange({ bike: !bike })} />
        {copy.bikeAccess}
      </label>
      <label className="check">
        <input type="checkbox" checked={parkAndRide} onChange={() => onChange({ parkAndRide: !parkAndRide })} />
        {copy.addParkAndRide}
      </label>
      <label className="check">
        <input type="checkbox" checked={driveThenBike} onChange={() => onChange({ driveThenBike: !driveThenBike })} />
        {copy.addDriveThenBike}
      </label>
    </>
  );
}
