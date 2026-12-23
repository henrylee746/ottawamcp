'use client';

import { type ReactNode, useEffect, useRef } from 'react';
import { clock, dateAndClock, sameDay } from '../ottawa-time.ts';
import { inLanguage, stopName } from '../stop-name.ts';
import type { ToolAnswer } from '../tools/caller.ts';
import { isStoBus } from '../bus-layers.ts';
import { ageText } from '../feed-status.ts';
import { useTool } from '../tools/client.ts';
import { useMinutes } from '../use-minutes.ts';
import { secondsSince, useServerNow } from '../use-now.ts';
import { busNoticeText, LiveStatus } from './live-status.tsx';
import { useCopy } from './locale.tsx';
import { Problem } from './problem.tsx';
import { RouteBadge } from './route-badge.tsx';
import { ServiceAlerts } from './service-alerts.tsx';

export type CityEvent = ToolAnswer<'road_events'>['events'][number];
export type Bus = ToolAnswer<'live_buses'>['buses'][number];
export type Lot = ToolAnswer<'park_and_ride'>['lots'][number];

/** The one thing the rider is looking at in place of the trips. */
export type Inspected =
  | { readonly kind: 'stop'; readonly code: string; readonly name: string; readonly at: string | null }
  | { readonly kind: 'event'; readonly id: number }
  | { readonly kind: 'lot'; readonly id: number }
  | { readonly kind: 'park-and-cycle'; readonly id: number }
  | { readonly kind: 'bus'; readonly bus: Bus };

export type NamedSpot = { readonly latitude: number; readonly longitude: number; readonly name: string | { readonly en: string; readonly fr: string } };

export function Panel({ title, backLabel, onClose, picked, children }: Shared & { title: string; children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opened = onClose !== null;
  useEffect(() => {
    if (!opened) return;
    // Focus alone scrolls only as far as the heading, which leaves the details below the fold.
    heading.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: 'start' });
  }, [opened, title, picked]);
  return (
    <section className="inspector" ref={section}>
      {onClose && (
        <button type="button" onClick={onClose}>
          {backLabel}
        </button>
      )}
      <h2 ref={heading} tabIndex={-1}>
        {title}
      </h2>
      {children}
    </section>
  );
}

type Shared = { backLabel: string; onClose: (() => void) | null; picked?: unknown };
export type { Shared as PanelProps };

export function StartAndEnd({ onStart, onEnd }: { onStart: (() => void) | null; onEnd: (() => void) | null }) {
  const { copy } = useCopy();
  return (
    <div className="buttons">
      {onStart && (
        <button type="button" onClick={onStart}>
          {copy.startHere}
        </button>
      )}
      {onEnd && (
        <button type="button" onClick={onEnd}>
          {copy.goHere}
        </button>
      )}
    </div>
  );
}

export function Departures({ stop, onStart, onEnd, ...shared }: Shared & { stop: Extract<Inspected, { kind: 'stop' }>; onStart: (() => void) | null; onEnd: (() => void) | null }) {
  const { language, copy } = useCopy();
  const board = useTool('next_departures', { stop_code: stop.code, limit: 10, language, ...(stop.at && { at: stop.at }) }, useMinutes(true));
  return (
    <Panel title={stopName(stop.name, language)} {...shared}>
      <p className="quiet">{copy.stopNumber(stop.code)}</p>
      <StartAndEnd onStart={onStart} onEnd={onEnd} />
      {/^\d{4}$/.test(stop.code) && (
        <p className="quick-links">
          <a className="quick-link" href={`sms:560560?body=${encodeURIComponent(stop.code)}`}>
            {copy.text560560(stop.code)}
          </a>
        </p>
      )}
      <h3>{copy.departures}</h3>
      {board.status === 'loading' && <Loading label={copy.loadingDepartures} />}
      {board.status === 'failed' && <Problem error={board.error} retry={board.retry} />}
      {board.status === 'ready' && (
        <>
          <p className="quiet">
            {board.answer.live_check.status === 'checked'
              ? copy.departuresLive(clock(board.answer.reference_time, language), clock(board.answer.live_check.as_of, language))
              : copy.departuresFrom(clock(board.answer.reference_time, language))}
            {board.stale && ` ${copy.notRefreshed}`}
          </p>
          {board.answer.service_alerts.length > 0 && (
            <>
              <h3>{copy.serviceAlerts}</h3>
              <ServiceAlerts alerts={board.answer.service_alerts} />
            </>
          )}
          {board.answer.alert_check.status === 'unavailable' && <p className="quiet">{copy.alertsUnchecked}</p>}
          {board.answer.departures.length === 0 && <p>{copy.noDepartures}</p>}
          <ul className="departures">
            {board.answer.departures.map((departure, i) => (
              <li key={i} className={departure.status === 'cancelled' ? 'cancelled' : undefined}>
                <time dateTime={departure.departure_time}>
                  {sameDay(departure.departure_time, board.answer.reference_time)
                    ? clock(departure.departure_time, language)
                    : dateAndClock(departure.departure_time, language)}
                </time>
                <RouteBadge ride={departure} />
                <span>
                  {departure.headsign === null ? copy.extraTrip : inLanguage(departure.headsign, language)}
                  {departure.platform && <span className="quiet">, {copy.platform(departure.platform)}</span>}{' '}
                  {departure.status === 'cancelled' ? (
                    <strong className="live live-off">{copy.cancelled}</strong>
                  ) : (
                    departure.scheduled_time !== null && (
                      <LiveStatus
                        status={departure.status}
                        scheduled={departure.scheduled_time}
                        expected={departure.departure_time}
                        mode={departure.mode}
                        liveChecked={board.answer.live_check.status === 'checked'}
                        notice={departure.bus_notice}
                        beforeStartTime={departure.before_start_time}
                        dueToStart={departure.due_to_start}
                      />
                    )
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}

export function EventDetails({ event, ...shared }: Shared & { event: CityEvent }) {
  const { language, copy } = useCopy();
  const when = (time: string) => dateAndClock(time, language);
  return (
    <Panel title={event.headline} {...shared}>
      <p>
        <span className={event.timing === 'not_in_effect' ? 'diamond diamond-outlined' : 'diamond'} aria-hidden="true" /> {copy.eventTypes[event.type]}
        {event.timing !== 'unknown' && `, ${copy.timingNow[event.timing].toLocaleLowerCase(language)}`}
      </p>
      <p>{event.message}</p>
      <dl>
        {event.lanes && (
          <div>
            <dt>{copy.lanes}</dt>
            <dd>{event.lanes}</dd>
          </div>
        )}
        <div>
          <dt>{copy.period}</dt>
          {event.schedule.length === 0 && <dd>{copy.noSchedule}</dd>}
          {event.schedule.map(({ start, end }) => (
            <dd key={start}>{end ? copy.fromTo(when(start), when(end)) : copy.fromOn(when(start))}</dd>
          ))}
        </div>
        <div>
          <dt>{copy.updated}</dt>
          <dd>{when(event.updated)}</dd>
        </div>
      </dl>
      <p className="note">
        {copy.onlyOneDirection}
        {event.latitude === null && ` ${copy.notOnMap}`}
      </p>
    </Panel>
  );
}

/** `bus` is as it was when chosen, and `now` is its latest position, if it still has one. `estimated` when the map moves it past that. */
export function BusDetails({ bus, now, estimated, ...shared }: Shared & { bus: Bus; now: Bus | undefined; estimated: boolean }) {
  const { language, copy } = useCopy();
  const nowMs = useServerNow();
  return (
    <Panel title={copy.bus(bus.route)} {...shared}>
      <p>{bus.headsign ? copy.toward(inLanguage(bus.headsign, language)) : copy.extraTrip}</p>
      <p>
        {now ? (
          <>
            {now.near_stop && `${copy.busNearStop(stopName(now.near_stop, language))} `}
            {copy.busSeen(clock(now.seen_at, language), ageText(secondsSince(now.seen_at, nowMs), language), isStoBus(now.trip_id) ? 'sto' : 'oc-transpo')}
            {estimated && ` ${copy.busEstimated}`}
            {now.bus_notice && <strong className="live live-off">{busNoticeText(now.bus_notice, copy)}</strong>}
          </>
        ) : (
          copy.busGone
        )}
      </p>
      <p className="quiet">{copy.busNumber(bus.bus_number)}</p>
    </Panel>
  );
}

export function LotDetails({ lot, onStart, onEnd, ...shared }: Shared & { lot: Lot; onStart: (lot: NamedSpot) => void; onEnd: (lot: NamedSpot) => void }) {
  const { copy } = useCopy();
  return (
    <Panel title={lot.name} {...shared}>
      <p className="quiet">{copy.parkAndRide}</p>
      <StartAndEnd onStart={() => onStart(lot)} onEnd={() => onEnd(lot)} />
      {lot.details && <p>{lot.details}</p>}
      <dl>
        <div>
          <dt>{copy.spaces}</dt>
          <dd>{lot.capacity ?? copy.unknown}</dd>
        </div>
        <div>
          <dt>{copy.accessibleSpaces}</dt>
          <dd>{lot.accessible_capacity ?? copy.unknown}</dd>
        </div>
      </dl>
      <p className="note">{copy.freeSpacesUnknown}</p>
      {lot.notes ? <p>{lot.notes}</p> : lot.permits_required && <p>{copy.permitRequired}</p>}
      {lot.link && /^https:\/\//i.test(lot.link) && (
        <p>
          <a href={lot.link}>{copy.lotPage}</a>
        </p>
      )}
    </Panel>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <p className="loading">
      {label} <progress aria-label={label} />
    </p>
  );
}
