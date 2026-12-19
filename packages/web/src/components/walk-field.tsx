'use client';

import { useId } from 'react';
import { WALK_CHOICES, type WalkChoice } from '../trip-url.ts';
import { useCopy } from './locale.tsx';

/** The planner's own limit, which the URL leaves out. */
const STANDARD_WALK = 800;

const PLANNER_WALK_SPEED_MPS = 1.2;
const ROUND_TO_MINUTES = 5;
const walkMinutes = (metres: number) => Math.round(metres / PLANNER_WALK_SPEED_MPS / 60 / ROUND_TO_MINUTES) * ROUND_TO_MINUTES;

/** How far the rider will walk to a stop, and whether to add a Park & Ride option. */
export function WalkField({
  walk,
  parkAndRide,
  onChange,
}: {
  walk: WalkChoice | null;
  parkAndRide: boolean;
  onChange: (change: { walk?: WalkChoice | null; parkAndRide?: boolean }) => void;
}) {
  const { language, copy } = useCopy();
  const id = useId();
  const choices = [WALK_CHOICES[0], null, WALK_CHOICES[1]] as const;
  const format = new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-CA');
  return (
    <>
      <fieldset className="walk-limit">
        <legend>{copy.walkLimit}</legend>
        <div className="modes">
          {choices.map((choice) => (
            <label key={choice ?? 'standard'}>
              <input type="radio" className="visually-hidden" name={id} checked={walk === choice} onChange={() => onChange({ walk: choice })} />
              {copy.walkMinutes(walkMinutes(choice ?? STANDARD_WALK))}
              <span className="visually-hidden"> ({format.format(choice ?? STANDARD_WALK)} m)</span>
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
