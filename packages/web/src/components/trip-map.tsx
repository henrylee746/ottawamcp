'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { GPUInitializationError, LngLatBounds, Map as MapLibre, NavigationControl, Popup, setWorkerUrl } from 'maplibre-gl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { BusView } from '../bus-layers.ts';
import { type Drawn, play, trackOf, type Tracks } from '../bus-track.ts';
import { translateAttribution } from '../map-attribution.ts';
import { blankMapStyle, mapStyleUrl, parseTheme } from '../theme.ts';
import type { LotWithStatus } from '../use-park-and-cycle.ts';
import type { Bus, CityEvent, Inspected, Lot } from './inspector.tsx';
import { useCopy } from './locale.tsx';
import { addOverlay, badgeImage, busBody, busImage, CITY_BUSES_ZOOM, type Feature, middleOf, nearestHit, point, type Position, setFeatures, showFarBuses, type SourceName } from './map-overlay.ts';
import { useTheme } from './theme.tsx';

setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

const OTTAWA = { center: [-75.695, 45.4] satisfies Position, zoom: 10.6 };
/** How far from a symbol a click still counts as on it. */
const CLICK_REACH = 12;
const SYMBOL_MARGIN = 16;
const CREDITS_CLEARANCE = 64;
/** How often a bus with an estimated position moves on the map. */
const MOVE_MS = 250;
const CLICKABLE = ['events', 'lots', 'park-and-cycle', 'bus-dots', 'buses', 'buses-bodies', 'own-buses', 'own-buses-bodies'];

export type Camera = { readonly center: Position; readonly zoom: number };

export type MapLeg = { readonly kind: 'walk' | 'bike' | 'ride' | 'drive'; readonly route: string; readonly colour: string; readonly path: readonly Position[] };

type Props = {
  /** Changes when the map should move to show the trip or its ends. */
  view: string;
  legs: readonly MapLeg[];
  from: Position | null;
  to: Position | null;
  events: readonly CityEvent[];
  onRoute: ReadonlySet<number>;
  lots: readonly Lot[];
  parkAndCycle: readonly LotWithStatus[];
  /** The ones the shown trip rides and the one the rider is looking at, drawn larger. */
  ownBuses: readonly Bus[];
  /** The estimated movement of `ownBuses` and `otherBuses`. One without a track stays at its report. */
  tracks: Tracks;
  otherBuses: readonly Bus[];
  /** Draws `otherBuses` as dots when zoomed out, instead of leaving them off. */
  farBuses: boolean;
  inspected: Inspected | null;
  onInspect: (thing: Inspected) => void;
  onPick: (end: 'from' | 'to', latitude: number, longitude: number) => void;
  /** Fires when the user physically zooms in or out (not on pan or programmatic fitBounds). */
  onUserZoom?: () => void;
  /** Where the map was before a language switch. It stays there instead of fitting the trip. */
  initialCamera: Camera | null;
  onCamera: (camera: Camera) => void;
  onView: (view: BusView) => void;
  /** False while the trip is still being planned, so its legs are not drawn yet. */
  settled: boolean;
  sheetShare: number;
};

type Trouble = 'unsupported' | 'no-background' | null;

const busKey = (bus: Bus) => `${bus.trip_id} ${bus.bus_number}`;

export default function TripMap({ view, legs, from, to, events, onRoute, lots, parkAndCycle, ownBuses, tracks, otherBuses, farBuses, inspected, onInspect, onPick, onUserZoom, initialCamera, onCamera, onView, settled, sheetShare }: Props) {
  const { copy } = useCopy();
  const { theme } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const appliedThemeRef = useRef(theme);
  const styledRef = useRef(false);
  const fallbackRef = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const [trouble, setTrouble] = useState<Trouble>(null);
  const [picked, setPicked] = useState<{ popup: Popup; content: HTMLElement; latitude: number; longitude: number } | null>(null);

  const hasTrip = legs.length > 0;
  const drawnRef = useRef(new Map<string, Drawn>());
  /** Where `bus` is drawn now, remembered so that it can wait there for its track to catch up. */
  function drawnBus(bus: Bus): { position: Position; bearing: number | null } {
    const track = trackOf(tracks, bus);
    if (!track) return { position: [bus.longitude, bus.latitude], bearing: bus.bearing };
    const key = busKey(bus);
    const drawn = play(track, Date.now() / 1000, drawnRef.current.get(key));
    drawnRef.current.set(key, drawn);
    return { position: drawn.position, bearing: drawn.bearing ?? bus.bearing };
  }

  function inspectedAt(): Position | null {
    if (!inspected || inspected.kind === 'stop') return null;
    if (inspected.kind === 'bus') {
      const bus = [...ownBuses, ...otherBuses].find(({ trip_id }) => trip_id === inspected.bus.trip_id);
      return bus ? drawnBus(bus).position : null;
    }
    const thing =
      inspected.kind === 'event'
        ? events.find(({ id }) => id === inspected.id)
        : inspected.kind === 'lot'
          ? lots.find(({ id }) => id === inspected.id)
          : parkAndCycle.find(({ id }) => id === inspected.id);
    return thing && thing.longitude !== null && thing.latitude !== null ? [thing.longitude, thing.latitude] : null;
  }

  const onZoomByUser = useEffectEvent(() => onUserZoom?.());
  const onMoved = useEffectEvent((moved: MapLibre) => {
    const { lng, lat } = moved.getCenter();
    onCamera({ center: [lng, lat], zoom: moved.getZoom() });
  });
  const reportView = useEffectEvent((shown: MapLibre) => {
    const bounds = shown.getBounds();
    onView(shown.getZoom() < CITY_BUSES_ZOOM ? null : { west: bounds.getWest(), south: bounds.getSouth(), east: bounds.getEast(), north: bounds.getNorth() });
  });
  const holdCamera = useRef(initialCamera !== null);
  const fittedView = useRef<string | null>(null);
  const restoredInspected = useRef(initialCamera === null ? null : inspected);

  const onClick = useEffectEvent((clicked: MapLibre, x: number, y: number, longitude: number, latitude: number) => {
    const near = clicked.queryRenderedFeatures([[x - CLICK_REACH, y - CLICK_REACH], [x + CLICK_REACH, y + CLICK_REACH]], { layers: CLICKABLE });
    const hit = nearestHit(near, { x, y }, (position) => clicked.project(position));
    if (hit) {
      const { id } = hit.properties;
      if (hit.source === 'events') onInspect({ kind: 'event', id: Number(id) });
      else if (hit.source === 'lots') onInspect({ kind: 'lot', id: Number(id) });
      else if (hit.source === 'park-and-cycle') onInspect({ kind: 'park-and-cycle', id: Number(id) });
      else {
        const bus = [...ownBuses, ...otherBuses].find(({ trip_id }) => trip_id === id);
        if (bus) onInspect({ kind: 'bus', bus });
      }
      return;
    }
    const content = document.createElement('div');
    const popup = new Popup({ maxWidth: '280px', closeButton: false }).setLngLat([longitude, latitude]).setDOMContent(content).addTo(clicked);
    popup.on('close', () => setPicked((last) => (last?.popup === popup ? null : last)));
    setPicked({ popup, content, latitude, longitude });
  });

  useEffect(() => {
    const initialTheme = parseTheme(document.documentElement.dataset.theme) ?? themeRef.current;
    themeRef.current = initialTheme;
    appliedThemeRef.current = initialTheme;
    styledRef.current = false;
    fallbackRef.current = false;
    let created: MapLibre;
    try {
      created = new MapLibre({ container: container.current!, style: mapStyleUrl(initialTheme), ...(initialCamera ?? OTTAWA), locale: copy.mapControls, dragRotate: false, pitchWithRotate: false });
    } catch (error) {
      if (!(error instanceof GPUInitializationError)) throw error;
      setTrouble('unsupported');
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const stopTranslating = translateAttribution(container.current!);
    created.on('style.load', () => {
      styledRef.current = true;
      addOverlay(created, themeRef.current);
      setMap(created);
      reportView(created);
      setStyleVersion((version) => version + 1);
    });
    created.on('error', (event) => {
      if (!styledRef.current && !fallbackRef.current) {
        fallbackRef.current = true;
        created.setStyle(blankMapStyle(themeRef.current), { diff: false });
      }
      if (!styledRef.current || 'sourceId' in event) setTrouble('no-background');
    });
    created.on('click', ({ point: { x, y }, lngLat: { lng, lat } }) => onClick(created, x, y, lng, lat));
    created.on('moveend', () => {
      onMoved(created);
      reportView(created);
    });
    created.on('zoomstart', (event) => {
      if ('originalEvent' in event && event.originalEvent) onZoomByUser();
    });
    for (const layer of CLICKABLE) {
      created.on('mouseenter', layer, () => (created.getCanvas().style.cursor = 'pointer'));
      created.on('mouseleave', layer, () => (created.getCanvas().style.cursor = ''));
    }
    return () => {
      stopTranslating();
      created.remove();
      setMap(null);
    };
  }, [copy]);

  useEffect(() => {
    if (!map || appliedThemeRef.current === theme) return;
    appliedThemeRef.current = theme;
    styledRef.current = false;
    fallbackRef.current = false;
    map.setStyle(mapStyleUrl(theme), { diff: false });
  }, [map, theme]);

  useEffect(() => {
    if (!map) return;
    const { fontFamily } = getComputedStyle(map.getContainer());
    let current = true;
    void document.fonts.load(`700 14px ${fontFamily}`).then(() => {
      if (!current) return;
      setFeatures(
        map,
        'badges',
        legs.filter((leg) => leg.kind === 'ride' && leg.path.length > 0).map((leg) => point(middleOf(leg.path), { icon: badgeImage(map, leg.route, leg.colour, fontFamily, theme) })),
      );
    });
    setFeatures(map, 'legs', legs.map(({ kind, colour, path }): Feature => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [...path] }, properties: { kind, colour } })));
    setFeatures(
      map,
      'stops',
      legs.filter((leg) => leg.kind === 'ride' && leg.path.length > 0).flatMap(({ path }) => [point(path[0]!), point(path.at(-1)!)]),
    );
    return () => {
      current = false;
    };
  }, [map, legs, styleVersion, theme]);

  useEffect(() => {
    if (!map) return;
    setFeatures(map, 'ends', [...(from ? [point(from, { icon: 'start' })] : []), ...(to ? [point(to, { icon: 'end' })] : [])]);
  }, [map, from, to, styleVersion]);

  useEffect(() => {
    if (!map) return;
    const placed = events.flatMap((event) => {
      if (event.latitude === null || event.longitude === null) return [];
      const icon = onRoute.has(event.id) ? 'event-on-route' : event.timing === 'not_in_effect' ? 'event-outlined' : 'event';
      const size = hasTrip && icon !== 'event-on-route' ? 0.7 : 1;
      return [point([event.longitude, event.latitude], { id: event.id, icon, size, rank: icon === 'event-on-route' ? 2 : icon === 'event' ? 1 : 0 })];
    });
    setFeatures(map, 'events', placed);
  }, [map, events, onRoute, hasTrip, styleVersion]);

  const busFeature = (shown: MapLibre, bus: Bus, own: boolean, fontFamily: string) => {
    const { position, bearing } = drawnBus(bus);
    return point(position, {
      id: bus.trip_id,
      body: busBody(bus.trip_id),
      icon: busImage(shown, bus.route, own, fontFamily, theme),
      scale: own ? 1.1 : 0.85,
      ...(bearing !== null && { bearing }),
      ...(bus.bus_notice?.state === 'stuck' && { stuck: true }),
    });
  };
  /** The places last given to the map for each source that moves. */
  const paintedRef = useRef(new Map<SourceName, string>());
  function paint(shown: MapLibre, source: SourceName, features: Feature[], onlyIfMoved: boolean) {
    const places = JSON.stringify(features.map(({ geometry }) => geometry.coordinates));
    if (onlyIfMoved && places === paintedRef.current.get(source)) return;
    paintedRef.current.set(source, places);
    setFeatures(shown, source, features);
  }
  const drawBuses = useEffectEvent((shown: MapLibre, fontFamily: string, onlyIfMoved = false) => {
    paint(shown, 'buses', otherBuses.map((bus) => busFeature(shown, bus, false, fontFamily)), onlyIfMoved);
    paint(shown, 'own-buses', ownBuses.map((bus) => busFeature(shown, bus, true, fontFamily)), onlyIfMoved);
  });
  const drawRing = useEffectEvent((shown: MapLibre, onlyIfMoved = false) => {
    const at = inspectedAt();
    paint(shown, 'inspected', at ? [point(at)] : [], onlyIfMoved);
  });

  useEffect(() => {
    if (map) showFarBuses(map, farBuses);
  }, [map, farBuses, styleVersion]);

  useEffect(() => {
    const tracked = new Set([...ownBuses, ...otherBuses].filter((bus) => trackOf(tracks, bus)).map(busKey));
    for (const key of drawnRef.current.keys()) if (!tracked.has(key)) drawnRef.current.delete(key);
    if (!map) return;
    const { fontFamily } = getComputedStyle(map.getContainer());
    let current = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    void document.fonts.load(`700 14px ${fontFamily}`).then(() => {
      if (!current) return;
      drawBuses(map, fontFamily);
      if (tracked.size === 0) return;
      timer = setInterval(() => {
        drawBuses(map, fontFamily, true);
        if (inspected?.kind === 'bus') drawRing(map, true);
      }, MOVE_MS);
    });
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [map, ownBuses, otherBuses, tracks, inspected, styleVersion, theme]);

  useEffect(() => {
    if (map) setFeatures(map, 'lots', lots.map((lot) => point([lot.longitude, lot.latitude], { id: lot.id })));
  }, [map, lots, styleVersion]);

  useEffect(() => {
    if (!map) return;
    const placed = parkAndCycle.map(({ id, longitude, latitude, status }) => point([longitude, latitude], { id, icon: status === 'summer-closed' ? 'park-and-cycle-outlined' : 'park-and-cycle' }));
    setFeatures(map, 'park-and-cycle', placed);
  }, [map, parkAndCycle, styleVersion]);

  useEffect(() => {
    if (!map) return;
    drawRing(map);
  }, [map, inspected, events, lots, parkAndCycle, ownBuses, tracks, otherBuses, styleVersion]);

  const wideScreen = () => window.matchMedia('(min-width: 900px)').matches;
  const underSheet = (shown: MapLibre) => (wideScreen() ? 0 : Math.round(shown.getContainer().clientHeight * sheetShare));

  const show = useEffectEvent((shown: MapLibre, also: readonly Position[] = []) => {
    const positions = [...also, ...legs.flatMap((leg) => leg.path), ...(from ? [from] : []), ...(to ? [to] : [])];
    if (positions.length === 0) return;
    const bounds = positions.reduce((all, position) => all.extend(position), new LngLatBounds());
    const { clientHeight } = shown.getContainer();
    // Both margins shrink on a short screen, such as a phone held sideways, which would otherwise leave no map to fit into.
    const padding = wideScreen()
      ? { top: 152, right: 72, bottom: 64, left: 64 }
      : { top: Math.min(76, Math.round(clientHeight * 0.1)), right: 64, bottom: underSheet(shown) + Math.min(CREDITS_CLEARANCE, Math.round(clientHeight * 0.15)), left: 32 };
    shown.fitBounds(bounds, { padding, maxZoom: 15 });
  });
  useEffect(() => {
    if (!map) return;
    if (holdCamera.current) {
      if (!settled) return;
      holdCamera.current = false;
      fittedView.current = view;
    }
    if (fittedView.current === view) return;
    fittedView.current = view;
    show(map);
  }, [map, view, settled]);

  // Not when the thing itself moves, so a bus does not pull the map back after the rider has looked elsewhere.
  const bringIntoView = useEffectEvent((shown: MapLibre) => {
    const at = inspectedAt();
    if (!at) return;
    const { x, y } = shown.project(at);
    const { clientWidth, clientHeight } = shown.getContainer();
    const covered = underSheet(shown);
    // Any part of a bus showing is enough, because moving for a bus refits the trip and changes the zoom.
    const margin = inspected?.kind === 'bus' ? -SYMBOL_MARGIN : SYMBOL_MARGIN;
    if (x >= margin && x <= clientWidth - margin && y >= margin && y <= clientHeight - covered - margin) return;
    // How far the bus is from the trip is what the rider wants to see.
    if (inspected?.kind === 'bus') show(shown, [at]);
    else shown.easeTo({ center: at, offset: [0, -covered / 2] });
  });
  useEffect(() => {
    if (map && (inspected === null || inspected !== restoredInspected.current)) bringIntoView(map);
  }, [map, inspected]);

  const lastShare = useRef(sheetShare);
  useEffect(() => {
    const raised = sheetShare > lastShare.current;
    lastShare.current = sheetShare;
    if (map && raised) bringIntoView(map);
  }, [map, sheetShare]);

  useEffect(() => {
    if (!picked) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (container.current?.contains(target)) return;
      if (picked.popup.getElement()?.contains(target)) return;
      picked.popup.remove();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [picked]);

  const choose = (end: 'from' | 'to') => {
    if (!picked) return;
    picked.popup.remove();
    onPick(end, picked.latitude, picked.longitude);
  };
  return (
    <>
      <div className="map" ref={container} />
      {trouble && <p className="map-trouble" data-trouble={trouble}>{trouble === 'unsupported' ? copy.mapUnsupported : copy.mapBackgroundFailed}</p>}
      {picked &&
        createPortal(
          <div className="buttons">
            <button type="button" onClick={() => choose('from')}>
              {copy.startHere}
            </button>
            <button type="button" onClick={() => choose('to')}>
              {copy.goHere}
            </button>
          </div>,
          picked.content,
        )}
    </>
  );
}
