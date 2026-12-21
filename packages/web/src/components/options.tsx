'use client';

import { type RefObject, useEffect, useId, useRef, useState } from 'react';
import type { Copy } from '../copy.ts';
import type { Language } from '../language.ts';
import { clock, day, duration, inOttawa, minutesBetween, sameDay } from '../ottawa-time.ts';
import { routeColour } from '../route-colour.ts';
import { type Axis, axisFor, labelWidth, segmentsOf } from '../ruler.ts';
import type { ToolAnswer } from '../tools/caller.ts';
import { optionKey } from '../trip-url.ts';
import { walkLabelFor } from '../walk-labels.ts';
import { useCopy } from './locale.tsx';
import { isDetourAlert } from './service-alerts.tsx';

export type Commute = ToolAnswer<'commute_advice'>;
export type Option = Commute['options'][number];

const FIRST_GUESS_WIDTH = 343;
/** Half the width of a time on the axis, with some space. */
const TICK_HALF = 24;

function useWidth(element: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(FIRST_GUESS_WIDTH);
  useEffect(() => {
    if (!element.current) return;
    const observer = new ResizeObserver(([entry]) => entry && setWidth(entry.contentRect.width));
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element]);
  return width;
}

/** The options as rows that share one time axis. */
export function Options({ commute, isNow, selected, onSelect }: { commute: Commute; isNow: boolean; selected: number; onSelect: (key: string) => void }) {
  const { language, copy } = useCopy();
  const name = useId();
  const ruler = useRef<HTMLDivElement>(null);
  const axis = axisFor(commute.options, commute.request.time, useWidth(ruler));
  const requestedLabel = isNow ? copy.nowMark : clock(commute.request.time, language);
  const requestedWidth = requestedLabel.length * 8;
  const requestedLeft = Math.min(Math.max((axis.requested ?? 0) - requestedWidth / 2, 0), axis.width - requestedWidth);
  const tickFits = (x: number) =>
    x > 14 && x < axis.width - 14 && (axis.requested === null || x + TICK_HALF < requestedLeft || x - TICK_HALF > requestedLeft + requestedWidth);

  return (
    <div className="options" role="radiogroup" aria-label={copy.tripsFound(commute.options.length)}>
      <div className="axis" aria-hidden="true">
        <div className="axis-scale" ref={ruler}>
          {axis.ticks.map((tick) => (
            <span key={tick.time} className="tick-label" style={{ left: tick.x }} hidden={!tickFits(tick.x)}>
              {clock(inOttawa(tick.time), language)}
            </span>
          ))}
          {axis.requested !== null && (
            <span className="requested-label" style={{ left: requestedLeft, width: requestedWidth }}>
              {requestedLabel}
            </span>
          )}
        </div>
      </div>
      {commute.options.map((option, i) => (
        <label className="option" key={optionKey(option)}>
          <input type="radio" className="visually-hidden" name={name} checked={i === selected} onChange={() => onSelect(optionKey(option))} />
          <span className="option-times">
            <span>
              <time dateTime={option.leave_at}>{clock(option.leave_at, language)}</time>
              <span className="option-to"> {copy.until} </span>
              <time dateTime={option.arrive_at}>{clock(option.arrive_at, language)}</time>
            </span>
            <span className="option-duration">{duration(minutesBetween(option.leave_at, option.arrive_at))}</span>
          </span>
          {!sameDay(option.leave_at, commute.request.time) && <span className="option-day">{day(option.leave_at, language)}</span>}
          <Strip option={option} axis={axis} />
          <span className="visually-hidden">{spokenLegs(option, copy)}</span>
          <OptionFacts option={option} all={commute.options} copy={copy} language={language} />
        </label>
      ))}
    </div>
  );
}

function Strip({ option, axis }: { option: Option; axis: Axis }) {
  const segments = segmentsOf(option, axis);
  const hangs = segments.some((segment) => segment.kind === 'ride' && segment.outside !== null);
  return (
    <span className={hangs ? 'strip strip-hangs' : 'strip'} aria-hidden="true">
      {axis.ticks.map((tick) => (
        <span key={tick.time} className="gridline" style={{ left: tick.x }} />
      ))}
      {axis.requested !== null && <span className="requested-line" style={{ left: axis.requested }} />}
      {segments.map((segment, i) => {
        if (segment.kind !== 'ride') return <span key={i} className={segment.kind} style={{ left: segment.x, width: segment.width }} />;
        const leg = option.legs[segment.leg];
        const backgroundColor = leg?.kind === 'ride' ? routeColour(leg) : undefined;
        return (
          <span key={i}>
            <span className="ride" style={{ left: segment.x, width: segment.width, backgroundColor }}>
              {segment.outside === null && segment.route}
            </span>
            {segment.outside !== null && (
              <span className="ride-label" style={{ left: segment.outside, width: labelWidth(segment.route), backgroundColor }}>
                {segment.route}
              </span>
            )}
          </span>
        );
      })}
    </span>
  );
}

function OptionFacts({ option, all, copy, language }: { option: Option; all: readonly Option[]; copy: Copy; language: Language }) {
  const rides = option.legs.filter((leg) => leg.kind === 'ride');
  const events = new Set(rides.flatMap((ride) => ride.road_events.map((event) => event.id))).size;
  const uniqueAlerts = [...new Map(rides.flatMap((ride) => ride.service_alerts.map((alert) => [alert.id, alert]))).values()];
  const detours = uniqueAlerts.filter(isDetourAlert).length;
  const alerts = uniqueAlerts.length;
  const bikeOnly = rides.length === 0 && option.legs.some((leg) => leg.kind === 'bike');
  const bikeMetres = option.bike_metres ?? 0;
  const formatDist = (distance: number) => (distance >= 1000 ? kilometres(distance, language) : metres(distance));
  const facts = [
    ...(option.park_and_ride ? [copy.parkAndRideFrom(option.park_and_ride.name)] : []),
    ...(rides.length === 0
      ? [bikeOnly ? copy.bikeOnly : copy.walkOnly]
      : [
          option.transfers === 0 ? copy.direct : copy.transfers(option.transfers),
          ...(bikeMetres > 0 ? [copy.biking(formatDist(bikeMetres))] : []),
          ...(option.walk_metres > 0 ? [copy.walking(metres(option.walk_metres))] : []),
          ...(option.fare ? [currencyCad(option.fare.amount, language)] : []),
        ]),
  ];
  // A label every option has does not help to choose.
  const labels = option.labels
    .filter((label) => label !== 'no_road_events')
    .filter((label) => !all.every((other) => other.labels.includes(label)))
    .map((label) => copy.labels[label]);
  const walkLabel = walkLabelFor(option, all);
  if (walkLabel) labels.push(copy[walkLabel]);
  return (
    <span className="option-facts">
      <span>{facts.join(', ')}</span>
      {labels.map((label) => (
        <strong key={label}>{label}</strong>
      ))}
      {events > 0 && (
        <span className="has-events">
          <span className="diamond" aria-hidden="true" /> {copy.eventsOnRoute(events)}
        </span>
      )}
      {detours > 0 ? (
        <span className="has-alerts">
          <span className="alert-mark" aria-hidden="true">
            !
          </span>{' '}
          {copy.detoursOnRoute(detours)}
        </span>
      ) : (
        alerts > 0 && (
          <span className="has-alerts">
            <span className="alert-mark" aria-hidden="true">
              !
            </span>{' '}
            {copy.alertsOnRoute(alerts)}
          </span>
        )
      )}
    </span>
  );
}

function spokenLegs(option: Option, copy: Copy): string {
  return option.legs
    .map((leg) =>
      leg.kind === 'walk'
        ? copy.walking(duration(minutesBetween(leg.depart, leg.arrive)))
        : leg.kind === 'bike'
          ? copy.biking(duration(minutesBetween(leg.depart, leg.arrive)))
          : leg.mode === 'o-train'
            ? copy.train(leg.route)
            : leg.agency === 'sto'
              ? copy.stoBus(leg.route)
              : copy.bus(leg.route),
    )
    .join(', ');
}

export function currencyCad(amount: number, language: Language): string {
  return new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-CA', { style: 'currency', currency: 'CAD' }).format(amount);
}

export function kilometres(distance: number, language: Language): string {
  const format = new Intl.NumberFormat(language === 'fr' ? 'fr-CA' : 'en-CA', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return `${format.format(distance / 1000)} km`;
}

export function metres(distance: number): string {
  return `${Math.max(10, Math.round(distance / 10) * 10)} m`;
}
