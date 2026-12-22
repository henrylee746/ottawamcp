'use client';

import { seasonStatus } from '@ottawamcp/server/park-and-cycle';
import { decodePolyline } from '@ottawamcp/server/polyline';
import { useMemo } from 'react';
import { chooseLots, metresBetween, rideIndex } from '../drive-then-bike.ts';
import { clock, ottawaNow } from '../ottawa-time.ts';
import type { ToolArguments } from '../tools/caller.ts';
import { type ToolState, useTool } from '../tools/client.ts';
import type { LotWithStatus, ParkAndCycleState } from '../use-park-and-cycle.ts';
import { useCopy } from './locale.tsx';
import { kilometres } from './options.tsx';

type Spot = { readonly latitude: number; readonly longitude: number };
type Ask = Pick<ToolArguments<'commute_advice'>, 'from' | 'to' | 'depart_at' | 'arrive_by' | 'language'>;

export type DriveThenBike =
  | { readonly status: 'off' | 'loading' | 'none' | 'lots-unavailable' | 'ride-unavailable' }
  | {
      readonly status: 'ready';
      readonly lot: LotWithStatus;
      readonly driveMetres: number;
      readonly bikeMetres: number;
      readonly minutes: number;
      readonly leave: string;
      readonly arrive: string;
      readonly driveStraightLine: [number, number][];
      readonly ride: [number, number][];
    };

export function useDriveThenBike(ask: Ask | null, lots: ParkAndCycleState, start: Spot | null, end: Spot | null, refresh: number): DriveThenBike {
  const date = (ask?.depart_at ?? ask?.arrive_by ?? ottawaNow()).slice(0, 10);
  const candidates = ask && lots.status === 'ready' && start && end ? chooseLots(lots.lots, start, end, date) : [];
  const rideFrom = (lot: LotWithStatus | undefined) => (ask && lot ? { ...ask, from: { latitude: lot.latitude, longitude: lot.longitude }, bike: true, limit: 1 } : null);
  // The next lot is asked about only when the one before it has no ride short enough.
  const rejected = (plan: ToolState<'commute_advice'>) => plan.status === 'ready' && rideIndex(plan.answer.options) < 0;
  const first = useTool('commute_advice', rideFrom(candidates[0]), refresh);
  const second = useTool('commute_advice', rideFrom(rejected(first) ? candidates[1] : undefined), refresh);
  const third = useTool('commute_advice', rideFrom(rejected(first) && rejected(second) ? candidates[2] : undefined), refresh);
  const plans = [first, second, third];
  const tried = plans.findIndex((plan) => !rejected(plan));
  const lot = candidates[tried];
  const plan = plans[tried];
  const answer = plan?.status === 'ready' ? plan.answer : null;

  return useMemo((): DriveThenBike => {
    if (!ask) return { status: 'off' };
    if (lots.status === 'failed') return { status: 'lots-unavailable' };
    if (lots.status === 'loading' || !start || !end) return { status: 'loading' };
    if (!lot || !plan) return { status: 'none' };
    if (plan.status === 'failed') return { status: 'ride-unavailable' };
    if (!answer) return { status: 'loading' };
    const index = rideIndex(answer.options);
    const option = answer.options[index];
    const path = answer.paths[index]?.[0];
    if (!option || path === undefined) return { status: 'none' };
    return {
      status: 'ready',
      lot: { ...lot, status: seasonStatus(lot.season, date) },
      driveMetres: metresBetween(start, lot),
      bikeMetres: option.bike_metres ?? 0,
      minutes: option.duration_minutes,
      leave: option.leave_at,
      arrive: option.arrive_at,
      driveStraightLine: [
        [start.longitude, start.latitude],
        [lot.longitude, lot.latitude],
      ],
      ride: decodePolyline(path).map(({ lat, lon }): [number, number] => [lon, lat]),
    };
  }, [ask === null, lots.status, lot?.id, start?.latitude, start?.longitude, end === null, plan?.status, answer, date]);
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
            <li>{text.drive(trip.lot.name[language], kilometres(trip.driveMetres, language))}</li>
            <li>{text.bike(kilometres(trip.bikeMetres, language))}</li>
          </ol>
          <p>
            {lots.status[trip.lot.status]} {trip.lot.paid === null ? lots.feeUnknown : trip.lot.paid ? lots.paid : lots.noFeeListed}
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
