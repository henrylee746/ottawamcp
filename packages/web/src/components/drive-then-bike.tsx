'use client';

import { decodePolyline } from '@ottawamcp/server/polyline';
import { useMemo } from 'react';
import { clock } from '../ottawa-time.ts';
import type { ToolAnswer, ToolArguments } from '../tools/caller.ts';
import { useTool } from '../tools/client.ts';
import { useCopy } from './locale.tsx';
import { kilometres } from './options.tsx';

type Ask = Pick<ToolArguments<'commute_advice'>, 'from' | 'to' | 'depart_at' | 'arrive_by' | 'language'>;
type Lot = NonNullable<ToolAnswer<'commute_advice'>['options'][number]['park_and_cycle']>;

export type DriveThenBike =
  | { readonly status: 'off' | 'loading' | 'none' | 'lots-unavailable' | 'ride-unavailable' }
  | {
      readonly status: 'ready';
      readonly lot: Lot;
      readonly bikeMetres: number;
      readonly minutes: number;
      readonly leave: string;
      readonly arrive: string;
      readonly driveStraightLine: [number, number][];
      readonly ride: [number, number][];
    };

export function useDriveThenBike(ask: Ask | null, refresh: number): DriveThenBike {
  const plan = useTool('commute_advice', ask && { ...ask, drive_then_bike: true, limit: 1 }, refresh);
  const answer = plan.status === 'ready' ? plan.answer : null;

  return useMemo((): DriveThenBike => {
    if (plan.status === 'idle') return { status: 'off' };
    if (plan.status === 'failed') return { status: 'ride-unavailable' };
    if (!answer) return { status: 'loading' };
    if (answer.search.no_drive_then_bike === 'lots_unavailable') return { status: 'lots-unavailable' };
    const index = answer.options.findIndex((option) => option.park_and_cycle);
    const option = answer.options[index];
    const lot = option?.park_and_cycle;
    const path = answer.paths[index]?.[0];
    if (!lot || path === undefined) return { status: 'none' };
    return {
      status: 'ready',
      lot,
      bikeMetres: option.bike_metres ?? 0,
      minutes: option.duration_minutes,
      leave: option.leave_at,
      arrive: option.arrive_at,
      driveStraightLine: [
        [answer.from.longitude, answer.from.latitude],
        [lot.longitude, lot.latitude],
      ],
      ride: decodePolyline(path).map(({ lat, lon }): [number, number] => [lon, lat]),
    };
  }, [plan.status, answer]);
}

export function DriveThenBikeCard({ trip, shown, onShow }: { trip: DriveThenBike; shown: boolean; onShow: () => void }) {
  const { language, copy } = useCopy();
  const text = copy.driveThenBike;
  const lots = copy.parkAndCycle;
  if (trip.status === 'off') return null;
  return (
    <section className="drive-then-bike">
      <h3>{text.title}</h3>
      {trip.status === 'loading' && <p role="status">{text.loading}</p>}
      {trip.status === 'none' && <p className="note">{text.none}</p>}
      {trip.status === 'lots-unavailable' && <p className="note">{lots.unavailable}</p>}
      {trip.status === 'ride-unavailable' && <p className="note">{text.rideFailed}</p>}
      {trip.status === 'ready' && (
        <>
          <p>
            <strong>{text.times(clock(trip.leave, language), clock(trip.arrive, language), trip.minutes)}</strong>
          </p>
          <ol>
            <li>{text.drive(trip.lot.name, kilometres(trip.lot.straight_line_m, language))}</li>
            <li>{text.bike(kilometres(trip.bikeMetres, language))}</li>
          </ol>
          <p>
            {lots.status[trip.lot.season]} {trip.lot.paid === null ? lots.feeUnknown : trip.lot.paid ? lots.paid : lots.noFeeListed}
          </p>
          <p className="quiet">
            {text.untimed} {lots.checkSigns}
          </p>
          <button type="button" aria-pressed={shown} onClick={onShow}>
            {shown ? text.hide : text.show}
          </button>
        </>
      )}
    </section>
  );
}
