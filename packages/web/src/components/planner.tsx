'use client';

import { decodePolyline } from '@ottawamcp/server/polyline';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { filterOtherBuses } from '../bus-layers.ts';
import { clock, day, ottawaNow } from '../ottawa-time.ts';
import { clampPanelWidth, maxPanelWidth, PANEL_MIN } from '../panel-width.ts';
import { formatPlaceLabel } from '../place-search.ts';
import { routeColour } from '../route-colour.ts';
import { stopName } from '../stop-name.ts';
import type { ToolArguments, ToolFailure } from '../tools/caller.ts';
import { type ToolState, useTool } from '../tools/client.ts';
import { useMinutes } from '../use-minutes.ts';
import { assignLanguage, chosenPoint, devicePoint, namedPoint, optionKey, pointLabel, type Place, readTrip, samePlace, type Trip, writeTrip } from '../trip-url.ts';
import { CityLists } from './city-lists.tsx';
import { FeedStatusBar } from './feed-status-bar.tsx';
import { LICENCE_URL } from './site-note.tsx';
import { StoCredit } from './sto-credit.tsx';
import { type Bus, BusDetails, Departures, EventDetails, type Inspected, Loading, LotDetails } from './inspector.tsx';
import { Itinerary } from './itinerary.tsx';
import { useCopy } from './locale.tsx';
import { type Commute, Options } from './options.tsx';
import { Problem } from './problem.tsx';
import { StopField } from './stop-field.tsx';
import { ToolLog } from './tool-log.tsx';
import type { MapLeg } from './trip-map.tsx';
import { WalkField } from './walk-field.tsx';
import { WhenField } from './when-field.tsx';

const TripMap = dynamic(() => import('./trip-map.tsx'), { ssr: false });

const EXAMPLE: Pick<Trip, 'from' | 'to'> = { from: { kind: 'stop', code: '3011' }, to: { kind: 'stop', code: '3009' } };
const PANEL_WIDTH_KEY = 'ottawamcp-panel-width';

type KnownStop = { readonly name: string; readonly latitude: number; readonly longitude: number };
type End = 'from' | 'to';

const toolPlace = (place: Place) => (place.kind === 'stop' ? { stop_code: place.code } : { latitude: place.latitude, longitude: place.longitude });

export function Planner({ databaseProblem }: { databaseProblem: ToolFailure | null }) {
  const { language, copy } = useCopy();
  const pathname = usePathname();
  const params = useSearchParams();
  const trip = useMemo(() => readTrip(params), [params]);
  const { from, to, when } = trip;

  const [known, setKnown] = useState<Readonly<Record<string, KnownStop>>>({});
  const [inspected, setInspected] = useState<Inspected | null>(null);
  const [layers, setLayers] = useState({ events: true, lots: false, ocBuses: false, stoBuses: false });
  const [locating, setLocating] = useState<'idle' | 'locating' | 'refused'>('idle');
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  const [panelBounds, setPanelBounds] = useState<{ max: number; value: number } | null>(null);
  const [filtersHidden, setFiltersHidden] = useState(false);
  const appRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const app = appRef.current;
    if (!app) return;
    const raw = localStorage.getItem(PANEL_WIDTH_KEY);
    if (raw !== null) {
      const stored = Number(raw);
      if (Number.isFinite(stored)) setPanelWidth(clampPanelWidth(stored, app.clientWidth));
    }
    const syncBounds = () => {
      const max = maxPanelWidth(app.clientWidth);
      const rendered = app.querySelector('.panel')?.getBoundingClientRect().width;
      const value = rendered ? clampPanelWidth(rendered, app.clientWidth) : PANEL_MIN;
      setPanelBounds({ max, value });
      setPanelWidth((prev) => (prev === null ? null : clampPanelWidth(prev, app.clientWidth)));
    };
    syncBounds();
    const observer = new ResizeObserver(syncBounds);
    observer.observe(app);
    return () => observer.disconnect();
  }, []);

  function go(change: Partial<Trip>, how: 'pushState' | 'replaceState' = 'pushState') {
    window.history[how](null, '', `${pathname}${writeTrip({ ...trip, ...change })}`);
  }
  function setTrip(change: Partial<Trip>) {
    setInspected(null);
    go({ option: null, ...change });
  }

  const same = samePlace(from, to);
  const request: ToolArguments<'commute_advice'> | null =
    from && to && !same
      ? {
          from: toolPlace(from),
          to: toolPlace(to),
          language,
          limit: 4,
          ...(when.kind !== 'now' && { [when.kind]: when.at }),
          ...(trip.walk !== null && { walk_limit_m: trip.walk }),
          ...(trip.parkAndRide && { park_and_ride: true }),
        }
      : null;
  const minutes = useMinutes(when.kind === 'now' && request !== null);
  const plan = useTool('commute_advice', request, minutes);
  const commute = plan.status === 'ready' ? plan.answer : null;
  const events = useTool('road_events', { language, limit: 200 });
  const lots = useTool('park_and_ride', { language, limit: 25 });

  // A shared link names stops by number only. Planning the trip returns their names, so a lookup is needed for one stop alone.
  const alone = request ? null : (from ?? to);
  const unknown = alone?.kind === 'stop' && !known[alone.code] ? alone.code : null;
  const lookup = useTool('find_stop', unknown ? { query: unknown, limit: 1 } : null);
  const found = lookup.status === 'ready' ? lookup.answer.stops.find((stop) => stop.stop_code === unknown) : undefined;

  function stopOf(end: End): KnownStop | null {
    const place = trip[end];
    if (place?.kind !== 'stop') return null;
    const planned = commute?.[end];
    if (planned?.stop_code === place.code && planned.stop_name) return { ...planned, name: planned.stop_name };
    return known[place.code] ?? (found?.stop_code === place.code ? found : null);
  }
  const stops = { from: stopOf('from'), to: stopOf('to') };
  function textOf(end: End): string {
    const place = trip[end];
    if (!place) return '';
    if (place.kind === 'point') return pointLabel(place, language) ?? copy.mapPoint(place.latitude, place.longitude);
    const stop = stops[end];
    return stop ? `${stopName(stop.name, language)} (${place.code})` : copy.stopNumber(place.code);
  }
  function positionOf(end: End): [number, number] | null {
    const place = trip[end];
    const spot = place?.kind === 'point' ? place : stops[end];
    return spot ? [spot.longitude, spot.latitude] : null;
  }
  const [fromLongitude, fromLatitude] = positionOf('from') ?? [];
  const [toLongitude, toLatitude] = positionOf('to') ?? [];
  const fromPosition = useMemo((): [number, number] | null => (fromLongitude === undefined || fromLatitude === undefined ? null : [fromLongitude, fromLatitude]), [fromLongitude, fromLatitude]);
  const toPosition = useMemo((): [number, number] | null => (toLongitude === undefined || toLatitude === undefined ? null : [toLongitude, toLatitude]), [toLongitude, toLatitude]);

  const selected = commute ? Math.max(0, commute.options.findIndex((option) => optionKey(option) === trip.option)) : 0;
  const option = commute?.options[selected];
  const legs = useMemo(() => (commute ? mapLegs(commute, selected) : []), [commute, selected]);
  const onRoute = useMemo(
    () => new Set(option?.legs.flatMap((leg) => (leg.kind === 'ride' ? leg.road_events.map((event) => event.id) : []))),
    [option],
  );
  const allEvents = events.status === 'ready' ? events.answer.events : NONE;
  const allLots = lots.status === 'ready' ? lots.answer.lots : NONE;
  // Events on the route stay visible when the others are turned off.
  const shownEvents = useMemo(() => (layers.events ? allEvents : allEvents.filter((event) => onRoute.has(event.id))), [layers.events, allEvents, onRoute]);

  const busRides = option?.legs.flatMap((leg) => (leg.kind === 'ride' && leg.status === 'predicted' ? [leg.trip_id] : [])) ?? [];
  const watched = inspected?.kind === 'bus' ? inspected.bus : null;
  const anyBuses = layers.ocBuses || layers.stoBuses;
  const busMinutes = useMinutes(anyBuses || watched !== null || busRides.length > 0, 30_000);
  const rideBuses = busesOf(useTool('live_buses', busRides.length > 0 ? { trip_ids: busRides } : null, busMinutes));
  // Asked for by itself, because the trip moves on to the next bus once this one has passed.
  const watchedNow = useTool('live_buses', watched ? { trip_ids: [watched.trip_id] } : null, busMinutes);
  const watchedBuses = busesOf(watchedNow);
  const cityBuses = useTool('live_buses', anyBuses ? { limit: 2000 } : null, busMinutes);
  const allBuses = busesOf(cityBuses);
  const ownBuses = useMemo(() => [...rideBuses, ...watchedBuses.filter((bus) => !has(rideBuses, bus))], [rideBuses, watchedBuses]);
  const otherBuses = useMemo(() => filterOtherBuses(allBuses, ownBuses, layers), [allBuses, ownBuses, layers]);

  function locate() {
    setLocating('locating');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating('idle');
        setTrip({ from: devicePoint(coords.latitude, coords.longitude) });
      },
      () => setLocating('refused'),
      { timeout: 10_000, maximumAge: 60_000 },
    );
  }

  const field = (end: End, action: React.ReactNode) => (
    <StopField
      label={copy[end]}
      value={textOf(end)}
      action={action}
      onPick={(picked) => {
        if (picked.kind === 'stop') {
          setKnown((last) => ({ ...last, [picked.stop.stop_code]: picked.stop }));
          setTrip({ [end]: { kind: 'stop', code: picked.stop.stop_code } });
        } else {
          const { place } = picked;
          const en = place.name_en ? formatPlaceLabel({ name: place.name_en, address: place.address }) : undefined;
          const fr = place.name_fr ? formatPlaceLabel({ name: place.name_fr, address: place.address }) : undefined;
          const names = en && fr ? { en, fr } : language === 'fr' ? { fr: formatPlaceLabel(place) } : { en: formatPlaceLabel(place) };
          setTrip({ [end]: namedPoint(place.latitude, place.longitude, names) });
        }
      }}
      onClear={() => setTrip({ [end]: null })}
    />
  );

  function resizeBy(next: number) {
    const app = appRef.current;
    if (!app) return;
    const width = clampPanelWidth(next, app.clientWidth);
    setPanelWidth(width);
    localStorage.setItem(PANEL_WIDTH_KEY, String(width));
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!window.matchMedia('(min-width: 900px)').matches) return;
    const app = appRef.current;
    const handle = event.currentTarget;
    if (!app) return;
    event.preventDefault();
    const originX = event.clientX;
    const origin = app.querySelector('.panel')?.getBoundingClientRect().width ?? PANEL_MIN;
    handle.setPointerCapture(event.pointerId);
    const move = (pointer: PointerEvent) => resizeBy(origin + pointer.clientX - originX);
    const stop = (pointer: PointerEvent) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
      resizeBy(origin + pointer.clientX - originX);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  }

  const appStyle: CSSProperties | undefined = panelWidth === null ? undefined : ({ '--panel-width': `${panelWidth}px` } as CSSProperties);
  return (
    <div className="app" ref={appRef} style={appStyle} data-filters={filtersHidden ? 'hidden' : 'shown'}>
      <main className="panel">
        <header>
          <h1>{copy.title}</h1>
          <nav className="header-links" aria-label={copy.headerNav}>
            <Link className="language" href={`/${language}/departures`}>
              {copy.departuresLink}
            </Link>
            <Link className="language" href={`/${language}/reliability`}>
              {copy.reliabilityLink}
            </Link>
            <Link className="language" href={`/${language}/mcp`}>
              {copy.useWithAi}
            </Link>
            <Link className="language" href={`/${language === 'en' ? 'fr' : 'en'}${writeTrip(assignLanguage(trip, language))}`} lang={language === 'en' ? 'fr' : 'en'} replace prefetch={false}>
              {copy.otherLanguage}
            </Link>
          </nav>
        </header>
        <FeedStatusBar />
        <button type="button" className="filters-toggle" aria-pressed={filtersHidden} onClick={() => setFiltersHidden((hidden) => !hidden)}>
          {filtersHidden ? copy.showSearch : copy.moreMap}
        </button>
        {databaseProblem && <Problem error={databaseProblem} />}
        <form className="trip-form" onSubmit={(event) => event.preventDefault()}>
          {field(
            'from',
            <button type="button" className="text-button" onClick={locate} disabled={locating === 'locating'}>
              {locating === 'locating' ? copy.locating : copy.useMyLocation}
            </button>,
          )}
          {locating === 'refused' && (
            <p className="note" role="alert">
              {copy.locationRefused}
            </p>
          )}
          {field(
            'to',
            <button type="button" className="text-button" onClick={() => setTrip({ from: to, to: from })} disabled={!from && !to}>
              {copy.swap}
            </button>,
          )}
          <WhenField when={when} onChange={(next) => setTrip({ when: next })} />
          <WalkField walk={trip.walk} parkAndRide={trip.parkAndRide} onChange={setTrip} />
        </form>
        <div className="answer">{answer()}</div>
        <div className="footer">
          <CityLists events={events} lots={lots} onInspect={setInspected} />
          <ToolLog />
        </div>
        <p className="credits">
          {copy.credits.data} <a href={LICENCE_URL}>{copy.credits.licence}</a>. {copy.credits.addresses} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>. {copy.credits.disclaimer}
        </p>
        <StoCredit />
      </main>
      <button
        type="button"
        className="panel-resize"
        role="slider"
        aria-label={copy.panelWidth}
        aria-valuemin={PANEL_MIN}
        aria-valuemax={panelBounds?.max}
        aria-valuenow={panelWidth ?? panelBounds?.value}
        aria-orientation="horizontal"
        onPointerDown={startResize}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          const app = appRef.current;
          const current = app?.querySelector('.panel')?.getBoundingClientRect().width ?? panelWidth ?? PANEL_MIN;
          event.preventDefault();
          resizeBy(current + (event.key === 'ArrowRight' ? 24 : -24));
        }}
      />
      <section className="map-area" aria-label={copy.map}>
        <TripMap
          view={`${fromPosition} ${toPosition} ${option ? optionKey(option) : ''}`}
          legs={legs}
          from={legs[0]?.path[0] ?? fromPosition}
          to={legs.at(-1)?.path.at(-1) ?? toPosition}
          events={shownEvents}
          onRoute={onRoute}
          lots={layers.lots ? allLots : NONE}
          ownBuses={ownBuses}
          otherBuses={otherBuses}
          inspected={inspected}
          onInspect={setInspected}
          onPick={(end, latitude, longitude) => setTrip({ [end]: chosenPoint(latitude, longitude) })}
        />
        <div className="layers">
          <label>
            <input type="checkbox" checked={layers.events} onChange={() => setLayers({ ...layers, events: !layers.events })} />
            <span className="diamond" aria-hidden="true" /> {copy.roadEventsShort}
          </label>
          <label>
            <input type="checkbox" checked={layers.lots} onChange={() => setLayers({ ...layers, lots: !layers.lots })} />
            <span className="lot-mark" aria-hidden="true">
              P
            </span>{' '}
            {copy.parkAndRide}
          </label>
          <label>
            <input type="checkbox" checked={layers.ocBuses} onChange={() => setLayers({ ...layers, ocBuses: !layers.ocBuses })} />
            <span className="bus-mark" aria-hidden="true" /> {copy.ocTranspoBuses}
          </label>
          <label>
            <input type="checkbox" checked={layers.stoBuses} onChange={() => setLayers({ ...layers, stoBuses: !layers.stoBuses })} />
            <span className="bus-mark bus-mark-sto" aria-hidden="true" /> {copy.stoBuses}
          </label>
          <p className="bus-note" role="status">
            {cityBuses.status === 'failed' && copy.errors[cityBuses.error.code]}
            {cityBuses.status === 'ready' &&
              (cityBuses.answer.live_check.status === 'checked' ? copy.busesSeen(clock(cityBuses.answer.live_check.as_of, language)) : copy.busesUnavailable)}
          </p>
          {layers.events && allEvents.some((event) => event.timing === 'not_in_effect') && (
            <p>
              <span className="diamond diamond-outlined" aria-hidden="true" /> {copy.outlined}
            </p>
          )}
        </div>
      </section>
    </div>
  );

  function answer() {
    if (inspected) return inspector(inspected, () => setInspected(null));
    if (request) return trips();
    if (same) return <p className="note">{copy.samePlace}</p>;
    const only = alone?.kind === 'stop' ? { code: alone.code, stop: stops.from ?? stops.to } : null;
    return (
      <>
        {!databaseProblem && (
          <div className="invitation">
            <p>{from ? copy.chooseEnd : to ? copy.chooseStart : copy.invitation}</p>
            {!alone && (
              <button type="button" onClick={() => setTrip(EXAMPLE)}>
                {copy.example}
              </button>
            )}
          </div>
        )}
        {only?.stop && inspector({ kind: 'stop', code: only.code, name: only.stop.name, at: null }, null)}
      </>
    );
  }

  function inspector(thing: Inspected, onClose: (() => void) | null) {
    const shared = { onClose, backLabel: request ? copy.back : copy.close };
    const startAt = ({ latitude, longitude }: { latitude: number; longitude: number }) => setTrip({ from: chosenPoint(latitude, longitude) });
    const endAt = ({ latitude, longitude }: { latitude: number; longitude: number }) => setTrip({ to: chosenPoint(latitude, longitude) });
    switch (thing.kind) {
      case 'stop': {
        const place: Place = { kind: 'stop', code: thing.code };
        return (
          <Departures
            stop={thing}
            onStart={onClose && !samePlace(from, place) ? () => setTrip({ from: place }) : null}
            onEnd={onClose && !samePlace(to, place) ? () => setTrip({ to: place }) : null}
            {...shared}
          />
        );
      }
      case 'event': {
        const event = allEvents.find(({ id }) => id === thing.id);
        return event && <EventDetails event={event} {...shared} />;
      }
      case 'bus': {
        // Only a live answer without the bus means it is gone. Until then its last position still holds.
        const answered = watchedNow.status === 'ready' && watchedNow.answer.live_check.status === 'checked';
        return <BusDetails bus={thing.bus} now={answered ? watchedBuses[0] : thing.bus} {...shared} />;
      }
      case 'lot': {
        const lot = allLots.find(({ id }) => id === thing.id);
        return lot && <LotDetails lot={lot} onStart={startAt} onEnd={endAt} {...shared} />;
      }
    }
  }

  function trips() {
    if (databaseProblem) return null;
    if (plan.status === 'failed') return <Problem error={plan.error} retry={plan.retry} />;
    if (!commute) return <Loading label={copy.planning} />;
    const { time, kind } = commute.request;
    const { no_transit: noTransit, widened } = commute.search;
    const explanation = noTransit
      ? { no_stop_near_origin: copy.noStopNearStart, no_stop_near_destination: copy.noStopNearEnd, no_service: copy.noService }[noTransit]
      : widened && (kind === 'depart_at' ? copy.widenedAfter : copy.widenedBefore);
    const today = ottawaNow().slice(0, 10) === time.slice(0, 10);
    const at = today ? clock(time, language) : `${clock(time, language)}, ${day(time, language)}`;
    const placeName = to?.kind === 'point' ? pointLabel(to, language) : undefined;
    return (
      <>
        <h2>{kind === 'depart_at' ? copy.tripsLeaving(at) : copy.tripsArriving(at)}</h2>
        {explanation && <p className="note">{explanation}</p>}
        {trip.parkAndRide && !commute.options.some((option) => option.park_and_ride) && <p className="note">{copy.noParkAndRide}</p>}
        {commute.options.length > 0 && (
          <>
            <Options commute={commute} isNow={when.kind === 'now'} selected={selected} onSelect={(key) => go({ option: key }, 'replaceState')} />
            <p className="quiet">
              {commute.live_check.status === 'checked' ? copy.live(clock(commute.live_check.as_of, language)) : copy.scheduled}
              {plan.status === 'ready' && plan.stale && ` ${copy.notRefreshed}`}
            </p>
          </>
        )}
        {option && (
          <Itinerary
            option={option}
            commute={commute}
            destination={stops.to ? stopName(stops.to.name, language) : placeName ?? copy.destination}
            buses={rideBuses}
            onOpenBus={(bus) => setInspected({ kind: 'bus', bus })}
            onOpenStop={(stop) => setInspected({ kind: 'stop', ...stop })}
          />
        )}
        <p className="visually-hidden" role="status">
          {copy.tripsFound(commute.options.length)}
        </p>
      </>
    );
  }
}

const NONE: readonly never[] = [];

const busesOf = (answer: ToolState<'live_buses'>): readonly Bus[] => (answer.status === 'ready' ? answer.answer.buses : NONE);
const has = (buses: readonly Bus[], { trip_id }: Bus) => buses.some((bus) => bus.trip_id === trip_id);

/** OC Transpo's bus shapes step a few metres to the curb and back at many stops, which draws as a row of bumps. */
function withoutSpurs<P extends { lat: number; lon: number }>(path: readonly P[]): P[] {
  return path.filter((_, i) => {
    const before = path[i - 1];
    const after = path[i + 1];
    return !before || !after || before.lat !== after.lat || before.lon !== after.lon;
  });
}

function mapLegs(commute: Commute, selected: number): MapLeg[] {
  const option = commute.options[selected];
  const paths = commute.paths[selected];
  if (!option || !paths) return [];
  const legs = option.legs.map((leg, i): MapLeg => {
    const path = withoutSpurs(decodePolyline(paths[i] ?? '')).map(({ lat, lon }): [number, number] => [lon, lat]);
    const route = leg.kind === 'ride' && leg.agency === 'sto' ? `STO ${leg.route}` : leg.kind === 'ride' ? leg.route : '';
    return leg.kind === 'walk' ? { kind: 'walk', route: '', colour: '', path } : { kind: 'ride', route, colour: routeColour(leg), path };
  });
  const lot = option.park_and_ride;
  if (!lot) return legs;
  // The drive is not routed, so it is drawn as the straight line it was measured along.
  const drive: [number, number][] = [
    [commute.from.longitude, commute.from.latitude],
    [lot.longitude, lot.latitude],
  ];
  return [{ kind: 'drive', route: '', colour: '', path: drive }, ...legs];
}
