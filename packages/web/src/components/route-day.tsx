'use client';

import { useRouter } from 'next/navigation';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { ottawaNow } from '../ottawa-time.ts';
import { clockHm } from '../schedule-date.ts';
import { stopName } from '../stop-name.ts';
import { useTool } from '../tools/client.ts';
import { Problem } from './problem.tsx';
import { RouteBadge } from './route-badge.tsx';
import { ScheduleDateField } from './schedule-date-field.tsx';

export function RouteDay({
  language,
  route,
  agency,
  date,
}: {
  language: Language;
  route: string;
  agency: 'oc-transpo' | 'sto';
  date: string | null;
}) {
  const copy = COPY[language];
  const router = useRouter();
  const day = date ?? ottawaNow().slice(0, 10);
  const schedule = useTool('route_schedule', { route, agency, date: day, language });

  function go(next: string) {
    const params = new URLSearchParams({ route, date: next });
    if (agency === 'sto') params.set('agency', 'sto');
    router.push(`/${language}/routes?${params}`);
  }

  const end = (stop: { name: string; stop_code: string | null }) =>
    stop.stop_code ? `${stopName(stop.name, language)} (${stop.stop_code})` : stopName(stop.name, language);

  return (
    <main className="schedule-page">
      <div className="schedule-toolbar">
        <ScheduleDateField value={day} onChange={go} />
      </div>
      {schedule.status === 'failed' && <Problem error={schedule.error} retry={schedule.retry} />}
      {schedule.status !== 'ready' && schedule.status !== 'failed' && <p className="quiet">{copy.loadingSchedule}</p>}
      {schedule.status === 'ready' && (
        <>
          <h1>
            <RouteBadge ride={schedule.answer} /> {schedule.answer.name}
          </h1>
          <p className="quiet">{copy.timetableNote}</p>
          {schedule.answer.directions.length === 0 ? (
            <p className="note">{copy.routeDayEmpty}</p>
          ) : (
            <ul className="schedule-groups">
              {schedule.answer.directions.map((direction) => (
                <li key={`${direction.headsign}\0${direction.from.name}\0${direction.to.name}\0${direction.from.stop_code}\0${direction.to.stop_code}`}>
                  <p className="schedule-group-head">
                    <span>{copy.toward(stopName(direction.headsign, language))}</span>
                    <span className="quiet">{copy.leavesFrom(end(direction.from), end(direction.to))}</span>
                  </p>
                  <p className="schedule-times">{direction.times.map((time) => clockHm(time, language)).join('  ')}</p>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
