'use client';

import Link from 'next/link';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { stopName } from '../stop-name.ts';
import { ottawaNow } from '../ottawa-time.ts';
import { useTool } from '../tools/client.ts';
import { usePendingPush } from './pending-navigation.tsx';
import { Problem } from './problem.tsx';
import { RouteBadge } from './route-badge.tsx';
import { ScheduleDateField } from './schedule-date-field.tsx';
import { ScheduleDrawer } from './schedule-drawer.tsx';

export function StopDay({ language, stop, date }: { language: Language; stop: string; date: string | null }) {
  const copy = COPY[language];
  const { push, spinner } = usePendingPush();
  const day = date ?? ottawaNow().slice(0, 10);
  const schedule = useTool('stop_schedule', { stop_code: stop, date: day, language });

  function go(next: string) {
    push(`/${language}/departures?stop=${stop}&view=day&date=${next}`);
  }

  return (
    <main className="schedule-page">
      {spinner}
      <div className="schedule-toolbar">
        <ScheduleDateField value={day} onChange={go} />
      </div>
      {schedule.status === 'failed' && <Problem error={schedule.error} retry={schedule.retry} />}
      {schedule.status !== 'ready' && schedule.status !== 'failed' && <p className="quiet">{copy.loadingSchedule}</p>}
      {schedule.status === 'ready' && (
        <>
          <h1>
            {stop} {stopName(schedule.answer.stop_name, language)}
          </h1>
          <p className="quiet">{copy.timetableNote}</p>
          {/^\d{4}$/.test(stop) && (
            <p className="quick-links">
              <a className="quick-link" href={`sms:560560?body=${encodeURIComponent(stop)}`}>
                {copy.text560560(stop)}
              </a>
            </p>
          )}
          {schedule.answer.groups.length === 0 ? (
            <p className="note">{copy.stopDayEmpty}</p>
          ) : (
            <ul className="schedule-groups">
              {schedule.answer.groups.map((group) => (
                <li key={`${group.route}\0${group.headsign}`}>
                  <ScheduleDrawer
                    language={language}
                    times={group.times}
                    heading={
                      <>
                        <RouteBadge ride={group} />
                        <span>{copy.toward(stopName(group.headsign, language))}</span>
                      </>
                    }
                    countLabel={copy.stopDayCount}
                    defaultOpen={schedule.answer.groups.length === 1}
                    footer={
                      <Link
                        className="schedule-route-link"
                        href={`/${language}/routes?route=${encodeURIComponent(group.route)}${date ? `&date=${day}` : ''}`}
                      >
                        {copy.fullRouteTimetable} →
                      </Link>
                    }
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
