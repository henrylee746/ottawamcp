'use client';

import { decodePolyline } from '@ottawamcp/server/polyline';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { ottawaNow } from '../ottawa-time.ts';
import { stopName } from '../stop-name.ts';
import { useTool } from '../tools/client.ts';
import { Problem } from './problem.tsx';
import { RouteBadge } from './route-badge.tsx';
import type { RouteMapDirection } from './route-map.tsx';
import { ScheduleDateField } from './schedule-date-field.tsx';
import { ScheduleDrawer } from './schedule-drawer.tsx';
import { useResizablePanel } from './use-resizable-panel.ts';

const RouteMap = dynamic(() => import('./route-map.tsx').then((mod) => mod.RouteMap), { ssr: false });
const PANEL_WIDTH_KEY = 'ottawamcp-route-panel-width';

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
  const [selectedDirection, setSelectedDirection] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const panel = useResizablePanel(stageRef, PANEL_WIDTH_KEY, '.route-panel');

  useEffect(() => {
    setSelectedDirection(0);
  }, [route, agency, day]);

  const mapDirections = useMemo<RouteMapDirection[]>(() => {
    if (schedule.status !== 'ready') return [];
    return schedule.answer.directions.flatMap((direction, index) => {
      const mapped = schedule.answer.mapDirections[index];
      if (!mapped) return [];
      const from = stopName(direction.from.name, language);
      const to = stopName(direction.to.name, language);
      return [
        {
          label: `${stopName(direction.headsign, language)} (${from} → ${to})`,
          path: decodePolyline(mapped.path).map(({ lat, lon }) => [lon, lat] as [number, number]),
          stops: mapped.stops,
        },
      ];
    });
  }, [schedule, language]);

  function go(next: string) {
    const params = new URLSearchParams({ route, date: next });
    if (agency === 'sto') params.set('agency', 'sto');
    router.push(`/${language}/routes?${params}`);
  }

  const end = (stop: { name: string; stop_code: string | null }) =>
    stop.stop_code ? `${stopName(stop.name, language)} (${stop.stop_code})` : stopName(stop.name, language);

  const hasMap = schedule.status === 'ready' && mapDirections.length > 0;
  const ocTranspoAlertsUrl = language === 'fr' ? 'https://www.octranspo.com/fr/alertes/' : 'https://www.octranspo.com/en/alerts/';
  const alertLinks = agency === 'oc-transpo' && (
    <p className="quick-links">
      <a className="quick-link" href="https://www.octranspo.com/alert-registration/" target="_blank" rel="noreferrer">
        {copy.myAlertsLink}
      </a>
      <a className="quick-link" href={ocTranspoAlertsUrl} target="_blank" rel="noreferrer">
        {copy.ocTranspoAlertsLink}
      </a>
    </p>
  );

  if (hasMap) {
    return (
      <div className="route-stage" ref={stageRef} style={panel.style}>
        <main className="route-panel">
          <div className="schedule-toolbar">
            <ScheduleDateField value={day} onChange={go} />
          </div>
          <h1>
            <RouteBadge ride={schedule.answer} /> {schedule.answer.name}
          </h1>
          <p className="quiet">{copy.timetableNote}</p>
          {alertLinks}
          {schedule.answer.directions.length === 0 ? (
            <p className="note">{copy.routeDayEmpty}</p>
          ) : (
            <ul className="schedule-groups">
              {schedule.answer.directions.map((direction) => (
                <li key={`${direction.headsign}\0${direction.from.name}\0${direction.to.name}\0${direction.from.stop_code}\0${direction.to.stop_code}`}>
                  <ScheduleDrawer
                    language={language}
                    times={direction.times}
                    heading={<span>{copy.toward(stopName(direction.headsign, language))}</span>}
                    subheading={<span className="quiet">{copy.leavesFrom(end(direction.from), end(direction.to))}</span>}
                    countLabel={copy.routeTripCount}
                    defaultOpen={schedule.answer.directions.length === 1}
                  />
                </li>
              ))}
            </ul>
          )}
        </main>
        <button type="button" className="panel-resize" aria-label={copy.routePanelWidth} {...panel.sliderProps} />
        <RouteMap
          language={language}
          mode={schedule.answer.mode}
          route={schedule.answer.route}
          directions={mapDirections}
          selected={selectedDirection < mapDirections.length ? selectedDirection : 0}
          onSelect={setSelectedDirection}
        />
      </div>
    );
  }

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
          {alertLinks}
          {schedule.answer.directions.length === 0 ? (
            <p className="note">{copy.routeDayEmpty}</p>
          ) : (
            <ul className="schedule-groups">
              {schedule.answer.directions.map((direction) => (
                <li key={`${direction.headsign}\0${direction.from.name}\0${direction.to.name}\0${direction.from.stop_code}\0${direction.to.stop_code}`}>
                  <ScheduleDrawer
                    language={language}
                    times={direction.times}
                    heading={<span>{copy.toward(stopName(direction.headsign, language))}</span>}
                    subheading={<span className="quiet">{copy.leavesFrom(end(direction.from), end(direction.to))}</span>}
                    countLabel={copy.routeTripCount}
                    defaultOpen={schedule.answer.directions.length === 1}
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
