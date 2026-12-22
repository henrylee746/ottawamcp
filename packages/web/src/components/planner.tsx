'use client';

import { decodePolyline } from '@ottawamcp/server/polyline';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { type BusView, filterOtherBuses, tripsInView } from '../bus-layers.ts';
import { DEFAULT_LAYERS, type Layers, readLayers, readSmoothBuses, writeLayers, writeSmoothBuses } from '../map-layers.ts';
import { trackOf, type Tracks } from '../bus-track.ts';
import { clampSheetPercent, nextSnap, SHEET_HEIGHTS, type SheetSnap, snapAfterDrag, snapOnUserZoom, stepSnap } from '../sheet-snap.ts';
import { clock, day, ottawaNow } from '../ottawa-time.ts';
import { formatPlaceLabel } from '../place-search.ts';
import { routeColour } from '../route-colour.ts';
import { hasPointOutsideServiceArea } from '../service-area.ts';
import { stopName } from '../stop-name.ts';
import type { ToolArguments, ToolFailure } from '../tools/caller.ts';
import { type ToolState, useTool, useToolKeepingLast } from '../tools/client.ts';
import { useMinutes } from '../use-minutes.ts';
import { useParkAndCycle } from '../use-park-and-cycle.ts';
import { assignLanguage, chosenPoint, devicePoint, EXAMPLE_TRIP, namedPoint, optionKey, pointLabel, type Place, readTrip, samePlace, type Trip, writeTrip } from '../trip-url.ts';
import { CityLists } from './city-lists.tsx';
import { FeedStatusBar } from './feed-status-bar.tsx';
import { LICENCE_URL, NccCredit, ReportBugLink } from './site-note.tsx';
import { StoCredit } from './sto-credit.tsx';
import { useOpenWhilePrinting } from './use-open-while-printing.ts';
import { type Bus, BusDetails, Departures, EventDetails, type Inspected, Loading, LotDetails, type NamedSpot } from './inspector.tsx';
import { Itinerary } from './itinerary.tsx';
import { useCopy } from './locale.tsx';
import { type Commute, Options } from './options.tsx';
import { CycleMark, ParkAndCycleDetails } from './park-and-cycle.tsx';
import { DriveThenBikeCard, useDriveThenBike } from './drive-then-bike.tsx';
import { Problem } from './problem.tsx';
import { StopField } from './stop-field.tsx';
import { ThemeToggle } from './theme-toggle.tsx';
import { ToolLog } from './tool-log.tsx';
import type { Camera, MapLeg } from './trip-map.tsx';
import { useResizablePanel } from './use-resizable-panel.ts';
import { WalkField } from './walk-field.tsx';
import { WhenField } from './when-field.tsx';

const TripMap = dynamic(() => import('./trip-map.tsx'), { ssr: false });

const PANEL_WIDTH_KEY = 'ottawamcp-panel-width';

type KnownStop = { readonly name: string; readonly latitude: number; readonly longitude: number };
type End = 'from' | 'to';

// Persists resolved stop names across client-side language switches (/en <-> /fr) and swaps.
const rememberedStops = new Map<string, KnownStop>();

type Carried = {
  readonly layersOpen: boolean;
  readonly inspected: Inspected | null;
  readonly sheetSnap: SheetSnap;
  readonly camera: Camera | null;
};

// Switching language remounts the whole page. The language link leaves what the rider was looking at here for the next one.
let carried: Carried | null = null;

const toolPlace = (place: Place) => (place.kind === 'stop' ? { stop_code: place.code } : { latitude: place.latitude, longitude: place.longitude });

function LocationIcon() {
  return (
    <svg className="text-button-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" />
    </svg>
  );
}

function SwapIcon() {
  return (
    <svg className="text-button-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7.5 4.5v15m0 0-3-3m3 3 3-3M16.5 19.5v-15m0 0-3 3m3-3 3 3" />
    </svg>
  );
}

function PrintIcon() {
  return (
    <svg className="text-button-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 9V3.5h10V9M7 17.5H4.5v-8h15v8H17M7 14h10v6.5H7z" />
    </svg>
  );
}

export function Planner({
  databaseProblem,
  initialStops = {},
}: {
  databaseProblem: ToolFailure | null;
  initialStops?: Readonly<Record<string, KnownStop>>;
}) {
  const { language, copy } = useCopy();
  const pathname = usePathname();
  const params = useSearchParams();
  const trip = useMemo(() => readTrip(params), [params]);
  const { from, to, when } = trip;

  const [known, setKnown] = useState<Readonly<Record<string, KnownStop>>>(() => ({
    ...Object.fromEntries(rememberedStops),
    ...initialStops,
  }));
  const [restored] = useState(() => carried);
  useEffect(() => {
    carried = null;
  }, []);
  const [inspected, setInspected] = useState<Inspected | null>(restored?.inspected ?? null);
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  // Read after the first render, because the server does not know what this tab chose.
  useEffect(() => setLayers(readLayers()), []);
  function toggleLayer(name: keyof Layers) {
    const next = { ...layers, [name]: !layers[name] };
    setLayers(next);
    writeLayers(next);
  }
  const [smooth, setSmooth] = useState(false);
  useEffect(() => setSmooth(readSmoothBuses()), []);
  function toggleSmooth() {
    setSmooth(!smooth);
    writeSmoothBuses(!smooth);
  }
  const [layersOpen, setLayersOpen] = useState(restored?.layersOpen ?? false);
  const [busView, setBusView] = useState<BusView>(null);
  const cameraRef = useRef(restored?.camera ?? null);
  const layersRef = useRef<HTMLDetailsElement>(null);
  const creditsRef = useRef<HTMLDetailsElement>(null);
  useOpenWhilePrinting(creditsRef);
  const activeLayers = Number(layers.events) + Number(layers.lots) + Number(layers.parkAndCycle) + Number(layers.ocBuses) + Number(layers.stoBuses);
  const [locating, setLocating] = useState<'idle' | 'locating' | 'refused'>('idle');
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>(restored?.sheetSnap ?? 'split');
  const dragRef = useRef<{ startY: number; startHeight: number; startSnap: SheetSnap; moved: boolean } | null>(null);
  const appRef = useRef<HTMLDivElement>(null);
  const tripRef = useRef(trip);
  tripRef.current = trip;
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 900px)');
    if (desktop.matches && !restored) setLayersOpen(true);
    const onPointerDown = (event: PointerEvent) => {
      if (desktop.matches) return;
      if (layersRef.current?.open && !layersRef.current.contains(event.target as Node)) {
        setLayersOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);
  const panel = useResizablePanel(appRef, PANEL_WIDTH_KEY, '.panel');

  function go(change: Partial<Trip>, how: 'pushState' | 'replaceState' = 'pushState') {
    window.history[how](null, '', `${pathname}${writeTrip({ ...tripRef.current, ...change })}`);
  }
  function setTrip(change: Partial<Trip>) {
    setInspected(null);
    go({ option: null, ...change });
  }

  const same = samePlace(from, to);
  const outsideArea = hasPointOutsideServiceArea(from, to);
  const request: ToolArguments<'commute_advice'> | null =
    from && to && !same
      ? {
          from: toolPlace(from),
          to: toolPlace(to),
          language,
          limit: 4,
          ...(when.kind !== 'now' && { [when.kind]: when.at }),
          ...(trip.mode !== null && { modes: [trip.mode] }),
          ...(trip.exclude.length > 0 && { exclude: [...trip.exclude] }),
          ...(trip.bike && { bike: true }),
          ...(trip.parkAndRide && { park_and_ride: true }),
        }
      : null;
  const minutes = useMinutes(when.kind === 'now' && request !== null);
  const plan = useTool('commute_advice', request, minutes);
  const commute = plan.status === 'ready' ? plan.answer : null;
  const events = useTool('road_events', { language, limit: 200 });
  const lots = useTool('park_and_ride', { language, limit: 25 });
  const parkAndCycle = useParkAndCycle();

  const formRef = useRef<HTMLFormElement>(null);
  const ends = request ? JSON.stringify([request.from, request.to]) : null;
  const shownEnds = useRef(ends);
  // A new trip, or the box unticked, goes back to drawing the selected option.
  useEffect(() => setCycleShown(false), [ends, trip.driveThenBike]);
  useEffect(() => {
    if (ends === shownEnds.current || (ends !== null && plan.status !== 'ready')) return;
    shownEnds.current = ends;
    // Details opened while the trip was loading stay where they are.
    if (ends !== null && !inspected && window.matchMedia('(min-width: 900px)').matches) formRef.current?.scrollIntoView({ block: 'start' });
  }, [ends, plan.status]);

  function rememberStops(entries: readonly (readonly [string, KnownStop])[]) {
    let changed = false;
    for (const [code, stop] of entries) {
      const existing = rememberedStops.get(code);
      if (!existing || existing.name !== stop.name || existing.latitude !== stop.latitude || existing.longitude !== stop.longitude) {
        rememberedStops.set(code, stop);
        changed = true;
      }
    }
    if (!changed) return;
    setKnown((last) => {
      let next: Record<string, KnownStop> | null = null;
      for (const [code, stop] of entries) {
        const existing = last[code];
        if (!existing || existing.name !== stop.name || existing.latitude !== stop.latitude || existing.longitude !== stop.longitude) {
          next ??= { ...last };
          next[code] = stop;
        }
      }
      return next ?? last;
    });
  }

  useEffect(() => {
    const entries = Object.entries(initialStops);
    if (entries.length > 0) rememberStops(entries);
  }, [initialStops]);

  useEffect(() => {
    if (!commute) return;
    const entries: [string, KnownStop][] = [];
    for (const end of ['from', 'to'] as const) {
      const planned = commute[end];
      if (planned?.stop_code && planned.stop_name) {
        entries.push([planned.stop_code, { name: planned.stop_name, latitude: planned.latitude, longitude: planned.longitude }]);
      }
    }
    if (entries.length > 0) rememberStops(entries);
  }, [commute]);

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
  const cycleAsk =
    trip.driveThenBike && request
      ? { from: request.from, to: request.to, language, ...(when.kind !== 'now' && { [when.kind]: when.at }) }
      : null;
  const cycle = useDriveThenBike(cycleAsk, minutes + parkAndCycle.attempt);
  const [cycleShown, setCycleShown] = useState(false);
  const onMapCycle = cycleShown && cycle.status === 'ready' ? cycle : null;
  const transitLegs = useMemo(() => (commute ? mapLegs(commute, selected) : []), [commute, selected]);
  const legs = useMemo(
    (): MapLeg[] =>
      onMapCycle
        ? [
            { kind: 'drive', route: '', colour: '', path: onMapCycle.driveStraightLine },
            { kind: 'bike', route: '', colour: '', path: onMapCycle.ride },
          ]
        : transitLegs,
    [onMapCycle, transitLegs],
  );
  const onRoute = useMemo(
    () => new Set(option?.legs.flatMap((leg) => (leg.kind === 'ride' ? leg.road_events.map((event) => event.id) : []))),
    [option],
  );
  const allEvents = events.status === 'ready' ? events.answer.events : NONE;
  const allLots = lots.status === 'ready' ? lots.answer.lots : NONE;
  const allParkAndCycle = parkAndCycle.status === 'ready' ? parkAndCycle.lots : NONE;
  // Events on the route stay visible when the others are turned off.
  const openEvent = inspected?.kind === 'event' ? inspected.id : null;
  const openLot = inspected?.kind === 'lot' ? inspected.id : null;
  const openCycleLot = inspected?.kind === 'park-and-cycle' ? inspected.id : (onMapCycle?.lot.lot_id ?? null);
  const shownEvents = useMemo(() => (layers.events ? allEvents : allEvents.filter((event) => onRoute.has(event.id) || event.id === openEvent)), [layers.events, allEvents, onRoute, openEvent]);
  const shownLots = useMemo(() => (layers.lots ? allLots : allLots.filter((lot) => lot.id === openLot)), [layers.lots, allLots, openLot]);
  const shownCycleLots = useMemo(() => (layers.parkAndCycle ? allParkAndCycle : allParkAndCycle.filter((lot) => lot.id === openCycleLot)), [layers.parkAndCycle, allParkAndCycle, openCycleLot]);

  const busRides = option?.legs.flatMap((leg) => (leg.kind === 'ride' && leg.status === 'predicted' ? [leg.trip_id] : [])) ?? [];
  const watched = inspected?.kind === 'bus' ? inspected.bus : null;
  const anyBuses = layers.ocBuses || layers.stoBuses;
  const busMinutes = useMinutes(anyBuses || watched !== null || busRides.length > 0, 30_000);
  const ridesNow = useTool('live_buses', busRides.length > 0 ? { trip_ids: busRides } : null, busMinutes);
  const rideBuses = busesOf(ridesNow);
  // Asked for by itself, because the trip moves on to the next bus once this one has passed.
  const watchedNow = useTool('live_buses', watched ? { trip_ids: [watched.trip_id] } : null, busMinutes);
  const cityBuses = useTool('live_buses', anyBuses ? { limit: 2000 } : null, busMinutes);
  const allBuses = busesOf(cityBuses);
  /** The tracks of the last answer for the view, which choose what the next one asks for. */
  const [heldTracks, setHeldTracks] = useState<Tracks>(NO_TRACKS);
  const inView = useMemo(() => (smooth ? tripsInView(allBuses, busView, layers, heldTracks) : []), [smooth, allBuses, busView, layers, heldTracks]);
  const inViewNow = useToolKeepingLast('live_buses', inView.length > 0 ? { trip_ids: inView, limit: 2000 } : null, busMinutes);
  // Without smooth movement the city's buses stay at their reports, so the answer for the whole city draws them.
  const drawnFrom = smooth ? inViewNow : cityBuses;
  const viewBuses = busesOf(drawnFrom);
  // The answer that already draws the bus goes first, because `watchedNow` can hold a newer report, which would move the bus on a click.
  const watchedFrom = [ridesNow, drawnFrom].find((answer) => watched && has(busesOf(answer), watched)) ?? watchedNow;
  const watchedAnswer = busesOf(watchedFrom);
  const watchedTrip = watched?.trip_id;
  const watchedBuses = useMemo(() => watchedAnswer.filter((bus) => bus.trip_id === watchedTrip), [watchedAnswer, watchedTrip]);
  const ownBuses = useMemo(() => [...rideBuses, ...watchedBuses.filter((bus) => !has(rideBuses, bus))], [rideBuses, watchedBuses]);
  const rideTracks = tracksOf(ridesNow);
  const watchedTracks = tracksOf(watchedFrom);
  const viewTracks = tracksOf(drawnFrom);
  if (viewTracks !== heldTracks) setHeldTracks(viewTracks);
  const tracks = useMemo(() => (smooth ? { ...viewTracks, ...watchedTracks, ...rideTracks } : NO_TRACKS), [smooth, viewTracks, watchedTracks, rideTracks]);
  const otherBuses = useMemo(() => filterOtherBuses(viewBuses, ownBuses, layers), [viewBuses, ownBuses, layers]);

  function locate() {
    if (!navigator.geolocation) {
      setLocating('refused');
      return;
    }
    setLocating('locating');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!mountedRef.current) return;
        setLocating('idle');
        setTrip({ from: devicePoint(coords.latitude, coords.longitude) });
      },
      () => {
        if (mountedRef.current) setLocating('refused');
      },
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
          rememberStops([[picked.stop.stop_code, picked.stop]]);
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

  /** Straight to the page, because drawing the whole planner again for every pointer move makes a drag stutter. */
  function drawSheet(percent: number, dragging: boolean) {
    const app = appRef.current;
    if (!app) return;
    app.style.setProperty('--sheet-height', `${percent}dvh`);
    if (dragging) app.dataset.dragging = 'true';
    else delete app.dataset.dragging;
  }

  function settleSheet(snap: SheetSnap) {
    drawSheet(SHEET_HEIGHTS[snap], false);
    setSheetSnap(snap);
  }

  function onSheetPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    const appHeight = appRef.current?.clientHeight ?? window.innerHeight;
    const startHeight = (SHEET_HEIGHTS[sheetSnap] / 100) * appHeight;
    dragRef.current = { startY: event.clientY, startHeight, startSnap: sheetSnap, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onSheetPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    const deltaY = drag.startY - event.clientY;
    if (Math.abs(deltaY) > 6) drag.moved = true;
    const appHeight = appRef.current?.clientHeight || window.innerHeight;
    drawSheet(clampSheetPercent(((drag.startHeight + deltaY) / appHeight) * 100), true);
  }

  function onSheetPointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    if (!drag.moved) {
      settleSheet(nextSnap(sheetSnap));
      return;
    }
    const deltaY = drag.startY - event.clientY;
    const appHeight = appRef.current?.clientHeight || window.innerHeight;
    const currentPct = clampSheetPercent(((drag.startHeight + deltaY) / appHeight) * 100);
    settleSheet(snapAfterDrag(drag.startSnap, currentPct, deltaY));
  }

  function onSheetKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setSheetSnap((current) => stepSnap(current, 1));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setSheetSnap((current) => stepSnap(current, -1));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      setSheetSnap((current) => nextSnap(current));
    }
  }

  const appStyle = { ...panel.style, '--sheet-height': `${SHEET_HEIGHTS[sheetSnap]}dvh` } as CSSProperties;

  return (
    <div className="app" ref={appRef} style={appStyle} data-sheet={sheetSnap}>
      <main className="panel">
        <button
          type="button"
          className="sheet-handle"
          aria-label={`${copy.sheetHandle} (${copy.sheetStates[sheetSnap]})`}
          onPointerDown={onSheetPointerDown}
          onPointerMove={onSheetPointerMove}
          onPointerUp={onSheetPointerUp}
          onPointerCancel={onSheetPointerUp}
          onKeyDown={onSheetKeyDown}
        >
          <span className="sheet-grab-bar" aria-hidden="true" />
        </button>
        <div className="panel-body">
        <header className="planner-header">
          <div className="planner-title-row">
            <h1>{copy.title}</h1>
            <div className="header-controls">
              <ThemeToggle />
              <Link className="language" href={`/${language === 'en' ? 'fr' : 'en'}${writeTrip(assignLanguage(trip, language))}`} lang={language === 'en' ? 'fr' : 'en'} replace prefetch={false} onNavigate={() => (carried = { layersOpen, inspected, sheetSnap, camera: cameraRef.current })}>
                {copy.otherLanguage}
              </Link>
            </div>
          </div>
          <nav className="header-links" aria-label={copy.headerNav}>
            <Link className="language" href={`/${language}/departures`}>
              {copy.departuresLink}
            </Link>
            <Link className="language" href={`/${language}/routes`}>
              {copy.routesLink}
            </Link>
            <Link className="language" href={`/${language}/reliability`}>
              {copy.reliabilityLink}
            </Link>
          </nav>
        </header>
        <FeedStatusBar />
        {databaseProblem && <Problem error={databaseProblem} />}
        <form className="trip-form" ref={formRef} onSubmit={(event) => event.preventDefault()}>
          {field(
            'from',
            <button type="button" className="text-button" onClick={locate} disabled={locating === 'locating'}>
              <LocationIcon />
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
              <SwapIcon />
              {copy.swap}
            </button>,
          )}
          <WhenField when={when} onChange={(next) => setTrip({ when: next })} />
          <WalkField mode={trip.mode} exclude={trip.exclude} bike={trip.bike} parkAndRide={trip.parkAndRide} driveThenBike={trip.driveThenBike} onChange={setTrip} />
        </form>
        <div className="answer">{answer()}</div>
        <div className="footer">
          <CityLists events={events} lots={lots} parkAndCycle={parkAndCycle} onInspect={setInspected} />
        </div>
        <aside className="ai-footer" aria-label={copy.useWithAi}>
          <Link className="language" href={`/${language}/mcp`}>
            {copy.useWithAi}
          </Link>
          <p className="quiet">{copy.useWithAiSummary}</p>
        </aside>
        <ToolLog />
        <details className="more more-quiet print-credits" ref={creditsRef}>
          <summary>{copy.disclaimers}</summary>
          <p className="credits">
            {copy.credits.data} <a href={LICENCE_URL}>{copy.credits.licence}</a>. {copy.credits.addresses} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>. <NccCredit /> {copy.credits.disclaimer}
          </p>
          <StoCredit />
        </details>
        <p className="credits credit-links">
          <Link className="language" href={`/${language}/changelog`}>
            {copy.changelogLink}
          </Link>
          <ReportBugLink className="language" />
        </p>
        </div>
      </main>
      <button type="button" className="panel-resize" aria-label={copy.panelWidth} {...panel.sliderProps} />
      <section className="map-area" aria-label={copy.map}>
        <TripMap
          view={`${fromPosition} ${toPosition} ${onMapCycle ? `cycle${onMapCycle.lot.lot_id}` : option ? optionKey(option) : ''}`}
          legs={legs}
          from={legs[0]?.path[0] ?? fromPosition}
          to={legs.at(-1)?.path.at(-1) ?? toPosition}
          events={shownEvents}
          onRoute={onRoute}
          lots={shownLots}
          parkAndCycle={shownCycleLots}
          ownBuses={ownBuses}
          tracks={tracks}
          otherBuses={otherBuses}
          inspected={inspected}
          onInspect={setInspected}
          onPick={(end, latitude, longitude) => setTrip({ [end]: chosenPoint(latitude, longitude) })}
          onUserZoom={() => setSheetSnap(snapOnUserZoom)}
          initialCamera={restored?.camera ?? null}
          onCamera={(camera) => (cameraRef.current = camera)}
          onView={setBusView}
          farBuses={!smooth}
          sheetShare={Math.min(SHEET_HEIGHTS[sheetSnap], SHEET_HEIGHTS.split) / 100}
          settled={plan.status !== 'loading'}
        />
        <details
          className="layers"
          ref={layersRef}
          open={layersOpen}
          onToggle={(event) => setLayersOpen(event.currentTarget.open)}
        >
          <summary className="layers-summary">
            <span>{copy.mapLayers}</span>
            {activeLayers > 0 && <span className="leave-out-count">{activeLayers}</span>}
          </summary>
          <div className="layers-body">
            <label>
              <input type="checkbox" checked={layers.events} onChange={() => toggleLayer('events')} />
              <span className="diamond" aria-hidden="true" /> {copy.roadEventsShort}
            </label>
            <label>
              <input type="checkbox" checked={layers.lots} onChange={() => toggleLayer('lots')} />
              <span className="lot-mark" aria-hidden="true">
                P
              </span>{' '}
              {copy.parkAndRide}
            </label>
            <label>
              <input type="checkbox" checked={layers.parkAndCycle} onChange={() => toggleLayer('parkAndCycle')} />
              <CycleMark /> {copy.parkAndCycle.layer}
            </label>
            <label>
              <input type="checkbox" checked={layers.ocBuses} onChange={() => toggleLayer('ocBuses')} />
              <span className="bus-mark" aria-hidden="true" /> {copy.ocTranspoBuses}
            </label>
            <label>
              <input type="checkbox" checked={layers.stoBuses} onChange={() => toggleLayer('stoBuses')} />
              <span className="bus-mark bus-mark-sto" aria-hidden="true" /> {copy.stoBuses}
            </label>
            <label className="layers-experiment">
              <input type="checkbox" checked={smooth} onChange={toggleSmooth} /> {copy.smoothBuses}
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
            {layers.parkAndCycle && parkAndCycle.status === 'failed' && <p role="status">{copy.parkAndCycle.unavailable}</p>}
            {layers.parkAndCycle && allParkAndCycle.some((lot) => lot.status === 'summer-closed') && (
              <p>
                <CycleMark outlined /> {copy.parkAndCycle.outlined}
              </p>
            )}
          </div>
        </details>
        {smooth && anyBuses && !busView && (
          <p className="zoom-note" role="status">
            {copy.zoomForBuses}
          </p>
        )}
      </section>
    </div>
  );

  function answer() {
    if (inspected) return inspector(inspected, () => setInspected(null));
    if (request) return trips();
    const notice = !databaseProblem && outsideArea && (
      <p className="note" role="status">
        {copy.outsideServiceArea}
      </p>
    );
    if (same) {
      return (
        <>
          {notice}
          <p className="note">{copy.samePlace}</p>
        </>
      );
    }
    const only = alone?.kind === 'stop' ? { code: alone.code, stop: stops.from ?? stops.to } : null;
    return (
      <>
        {notice}
        {!databaseProblem && (
          <div className="invitation">
            <p>{from ? copy.chooseEnd : to ? copy.chooseStart : copy.invitation}</p>
            {!alone && (
              <button type="button" onClick={() => setTrip(EXAMPLE_TRIP)}>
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
    const shared = { onClose, backLabel: request ? copy.back : copy.close, picked: thing };
    const lotPoint = ({ latitude, longitude, name }: NamedSpot) => namedPoint(latitude, longitude, typeof name === 'string' ? { en: name, fr: name } : name);
    const startAt = (lot: NamedSpot) => setTrip({ from: lotPoint(lot) });
    const endAt = (lot: NamedSpot) => setTrip({ to: lotPoint(lot) });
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
        return event ? (
          <EventDetails event={event} {...shared} />
        ) : (
          onClose && (
            <button type="button" className="back" onClick={onClose}>
              {shared.backLabel}
            </button>
          )
        );
      }
      case 'bus': {
        // Only a live answer without the bus means it is gone. Until then its last position still holds.
        const answered = watchedFrom.status === 'ready' && watchedFrom.answer.live_check.status === 'checked';
        const now = answered ? watchedBuses[0] : thing.bus;
        return <BusDetails bus={thing.bus} now={now} estimated={now !== undefined && trackOf(tracks, now) !== undefined} {...shared} />;
      }
      case 'lot': {
        const lot = allLots.find(({ id }) => id === thing.id);
        return lot ? (
          <LotDetails lot={lot} onStart={startAt} onEnd={endAt} {...shared} />
        ) : (
          onClose && (
            <button type="button" className="back" onClick={onClose}>
              {shared.backLabel}
            </button>
          )
        );
      }
      case 'park-and-cycle': {
        const lot = allParkAndCycle.find(({ id }) => id === thing.id);
        return lot ? (
          <ParkAndCycleDetails lot={lot} onStart={startAt} onEnd={endAt} {...shared} />
        ) : (
          onClose && (
            <button type="button" className="back" onClick={onClose}>
              {shared.backLabel}
            </button>
          )
        );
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
      ? {
          no_stop_near_origin: trip.bike ? copy.noStopNearStartBike : copy.noStopNearStart,
          no_stop_near_destination: trip.bike ? copy.noStopNearEndBike : copy.noStopNearEnd,
          no_service: trip.exclude.length > 0 ? copy.noTransitAfterExclude : trip.mode ? copy.noServiceForMode(trip.mode) : copy.noService,
        }[noTransit]
      : widened && (kind === 'depart_at' ? copy.widenedAfter : copy.widenedBefore);
    const today = ottawaNow().slice(0, 10) === time.slice(0, 10);
    const at = today ? clock(time, language) : `${clock(time, language)}, ${day(time, language)}`;
    const placeName = to?.kind === 'point' ? pointLabel(to, language) : undefined;
    return (
      <>
        <h2>{kind === 'depart_at' ? copy.tripsLeaving(at) : copy.tripsArriving(at)}</h2>
        <p className="print-summary">{copy.printSummary(textOf('from'), textOf('to'))}</p>
        {outsideArea && (
          <p className="note" role="status">
            {copy.outsideServiceArea}
          </p>
        )}
        {explanation && <p className="note">{explanation}</p>}
        {trip.parkAndRide && !commute.options.some((option) => option.park_and_ride) && <p className="note">{copy.noParkAndRide}</p>}
        {commute.options.length > 0 && (
          <>
            <Options commute={commute} isNow={when.kind === 'now'} selected={selected} onSelect={(key) => { setCycleShown(false); go({ option: key }, 'replaceState'); }} />
            <p className="quiet">
              {commute.live_check.status === 'checked' ? copy.live(clock(commute.live_check.as_of, language)) : copy.scheduled}
              {(() => {
                const hasWalk = commute.options.some((item) => item.legs.some((leg) => leg.kind === 'walk'));
                const hasBike = commute.options.some((item) => item.legs.some((leg) => leg.kind === 'bike'));
                if (hasWalk && hasBike) return ` ${copy.walkAndBikeEstimate}`;
                if (hasBike) return ` ${copy.bikeEstimate}`;
                if (hasWalk) return ` ${copy.walkEstimate}`;
                return null;
              })()}
              {plan.status === 'ready' && plan.stale && ` ${copy.notRefreshed}`}
            </p>
            <button type="button" className="text-button print-trip" onClick={() => window.print()}>
              <PrintIcon />
              {copy.printTrip}
            </button>
          </>
        )}
        <DriveThenBikeCard trip={cycle} shown={cycleShown} onShow={() => setCycleShown(!cycleShown)} />
        {option && (
          <Itinerary
            option={option}
            commute={commute}
            destination={stops.to ? stopName(stops.to.name, language) : placeName ?? copy.destination}
            buses={rideBuses}
            tracks={tracks}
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
const NO_TRACKS: Tracks = {};
const tracksOf = (answer: ToolState<'live_buses'>): Tracks => (answer.status === 'ready' ? answer.answer.tracks : NO_TRACKS);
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
    if (leg.kind === 'walk' || leg.kind === 'bike') return { kind: leg.kind, route: '', colour: '', path };
    const route = leg.agency === 'sto' ? `STO ${leg.route}` : leg.route;
    return { kind: 'ride', route, colour: routeColour(leg), path };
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
