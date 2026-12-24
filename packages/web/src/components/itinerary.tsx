'use client';

import { trackOf, type Tracks } from '../bus-track.ts';
import { clock, duration, minutesBetween } from '../ottawa-time.ts';
import { ageText } from '../feed-status.ts';
import { secondsSince, useServerNow } from '../use-now.ts';
import { routeColour } from '../route-colour.ts';
import { stopName, inLanguage } from '../stop-name.ts';
import type { Bus } from './inspector.tsx';
import { LiveStatus } from './live-status.tsx';
import { useCopy } from './locale.tsx';
import { type Commute, currencyCad, kilometres, metres, type Option } from './options.tsx';
import { RouteBadge } from './route-badge.tsx';
import { ServiceAlerts } from './service-alerts.tsx';

type Leg = Option['legs'][number];
type Ride = Extract<Leg, { kind: 'ride' }>;
export type OpenStop = (stop: { code: string; name: string; at: string | null }) => void;

const DAY_MS = 24 * 60 * 60_000;

function coord(value: number): string {
  return String(Number(value.toFixed(6)));
}

function transitDirectionsUrl(from: Commute['from'], to: Commute['to'], language: 'en' | 'fr'): string {
  return `https://transitapp.com/${language}/trip?origin=${coord(from.latitude)},${coord(from.longitude)}&destination=${coord(to.latitude)},${coord(to.longitude)}`;
}

type Props = {
  option: Option;
  commute: Commute;
  destination: string;
  /** Those running the rides of this option. */
  buses: readonly Bus[];
  tracks: Tracks;
  onOpenStop: OpenStop;
  onOpenBus: (bus: Bus) => void;
};

export function Itinerary({ option, commute, destination, buses, tracks, onOpenStop, onOpenBus }: Props) {
  const { language, copy } = useCopy();
  const nowMs = useServerNow();
  const rides = option.legs.filter((leg) => leg.kind === 'ride');
  const hasEvents = rides.some((ride) => ride.road_events.length > 0);
  const hasAlerts = rides.some((ride) => ride.service_alerts.length > 0);
  const daysAhead = Date.parse(commute.request.time) - nowMs > DAY_MS;
  const accessUnknown = rides.some((ride) => ride.from.wheelchair_boarding === 'unknown' || ride.to.wheelchair_boarding === 'unknown');
  const lot = option.park_and_ride;
  return (
    <section className="itinerary" aria-labelledby="itinerary-title">
      <h2 id="itinerary-title">{copy.details}</h2>
      <ol>
        {lot && (
          <li className="leg leg-drive">
            <p>
              <strong>{copy.driveTo(lot.name, kilometres(lot.straight_line_m, language))}</strong>
            </p>
            <p className="quiet">{copy.driveNotTimed}</p>
          </li>
        )}
        {option.legs.map((leg, i) => {
          const wait = i === 0 ? 0 : minutesBetween(option.legs[i - 1]!.arrive, leg.depart);
          const minutes = minutesBetween(leg.depart, leg.arrive);
          if (leg.kind === 'walk' || leg.kind === 'bike') {
            const distance = leg.kind === 'bike' && leg.metres >= 1000 ? kilometres(leg.metres, language) : metres(leg.metres);
            const text = leg.kind === 'bike' ? copy.bikeTo(distance, leg.to ? placeName(leg.to) : destination) : copy.walkTo(distance, leg.to ? placeName(leg.to) : destination);
            return (
              <li key={i} className={leg.kind === 'bike' ? 'leg leg-bike' : 'leg leg-walk'}>
                {i === 0 && <time dateTime={leg.depart}>{clock(leg.depart, language)}</time>}
                <p>
                  {text}
                  {minutes > 0 && `, ${duration(minutes)}`}
                </p>
              </li>
            );
          }
          return (
            <RideLeg
              key={i}
              ride={leg}
              wait={wait}
              nowMs={nowMs}
              liveChecked={commute.live_check.status === 'checked'}
              bus={buses.find((bus) => bus.trip_id === leg.trip_id)}
              tracks={tracks}
              onOpenStop={onOpenStop}
              onOpenBus={onOpenBus}
            />
          );
        })}
        {(option.legs.at(-1)?.kind === 'walk' || option.legs.at(-1)?.kind === 'bike') && (
          <li className="leg leg-end">
            <time dateTime={option.arrive_at}>{clock(option.arrive_at, language)}</time>
            <p>
              <strong>{copy.arrive}</strong>
            </p>
          </li>
        )}
      </ol>
      {rides.length > 0 && (
        <p className="quick-links">
          <a className="quick-link" href={transitDirectionsUrl(commute.from, commute.to, language)} target="_blank" rel="noreferrer">
            {copy.openInTransit}
          </a>
        </p>
      )}
      {option.fare && (
        <p className="note fare-note">
          {copy.fareSummary(currencyCad(option.fare.amount, language), currencyCad(option.fare.cash_amount, language))} {option.fare.note}
        </p>
      )}
      {hasEvents && <p className="note">{copy.eventCaveat}</p>}
      {accessUnknown && <p className="note">{copy.stopsAccessUnknown}</p>}
      {hasAlerts && <p className="note">{copy.alertCaveat}</p>}
      {rides.length > 0 && commute.alert_check.status === 'unavailable' && <p className="note">{copy.alertsUnchecked}</p>}
      {rides.length > 0 && commute.road_check.status === 'unavailable' && <p className="note">{copy.eventsUnchecked}</p>}
      {rides.length > 0 && commute.road_check.status === 'checked' && daysAhead && <p className="note">{copy.eventsPublishedNow}</p>}
    </section>
  );

  function placeName(stop: NonNullable<Extract<Leg, { kind: 'walk' | 'bike' }>['to']>): string {
    const name = stopName(stop.name, language);
    return stop.platform ? `${name}, ${copy.platform(stop.platform)}` : name;
  }
}

function RideLeg({
  ride,
  wait,
  nowMs,
  liveChecked,
  bus,
  tracks,
  onOpenStop,
  onOpenBus,
}: { ride: Ride; wait: number; nowMs: number; liveChecked: boolean; bus: Bus | undefined } & Pick<Props, 'tracks' | 'onOpenStop' | 'onOpenBus'>) {
  const { language, copy } = useCopy();
  const busAge = (seenAt: string) => ageText(secondsSince(seenAt, nowMs), language);
  const stopLine = (verb: string, stop: Ride['from'], at: string) => {
    const name = stopName(stop.name, language);
    const { stop_code: code } = stop;
    return (
      <p className="stop-line">
        {verb}{' '}
        {code ? (
          <button type="button" className="stop-link" onClick={() => onOpenStop({ code, name: stop.name, at })}>
            {name}
          </button>
        ) : (
          <strong>{name}</strong>
        )}
        {stop.platform && `, ${copy.platform(stop.platform)}`}
        {stop.wheelchair_boarding !== 'unknown' && `, ${copy.stopAccess[stop.wheelchair_boarding]}`}
      </p>
    );
  };
  return (
    <li className="leg leg-ride" style={{ '--route': routeColour(ride) }}>
      {wait > 0 && <p className="wait-line">{copy.wait(duration(wait))}</p>}
      <time dateTime={ride.depart}>{clock(ride.depart, language)}</time>
      <div>
        <p className="ride-line">
          <RouteBadge ride={ride} /> <span>{copy.toward(inLanguage(ride.headsign, language))}</span>
        </p>
        <LiveStatus
          status={ride.status}
          scheduled={ride.scheduled_depart}
          expected={ride.depart}
          beforeStartTime={ride.before_start_time}
          dueToStart={ride.due_to_start}
          mode={ride.mode}
          liveChecked={liveChecked}
          notice={ride.bus_notice}
        />
        <p className="quiet">{copy.vehicleAccess[ride.wheelchair_accessible]}</p>
        {bus && (
          <button type="button" className="stop-link" onClick={() => onOpenBus(bus)}>
            {bus.near_stop ? copy.busNear(stopName(bus.near_stop, language), clock(bus.seen_at, language), busAge(bus.seen_at)) : copy.busOnMap(clock(bus.seen_at, language), busAge(bus.seen_at))}
          </button>
        )}
        {bus && trackOf(tracks, bus) && <p className="quiet">{copy.busEstimated}</p>}
        {stopLine(copy.getOn, ride.from, ride.depart)}
        <ServiceAlerts alerts={ride.service_alerts} />
        {ride.road_events.length > 0 && (
          <ul className="leg-events">
            {ride.road_events.map((event) => (
              <li key={event.id}>
                <details>
                  <summary>
                    <span className="diamond" aria-hidden="true" /> {event.headline}
                  </summary>
                  <p>{event.message}</p>
                  <p className="quiet">{copy.timingOfRide[event.timing]}</p>
                </details>
              </li>
            ))}
          </ul>
        )}
      </div>
      <time dateTime={ride.arrive}>{clock(ride.arrive, language)}</time>
      {stopLine(copy.getOff, ride.to, ride.arrive)}
    </li>
  );
}
