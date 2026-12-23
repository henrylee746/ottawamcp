'use client';

import { LngLatBounds, type Map as MapLibre, Popup } from 'maplibre-gl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { trackOf } from '../bus-track.ts';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { routeColour } from '../route-colour.ts';
import { stopName } from '../stop-name.ts';
import { type RouteDirection, useRouteBuses } from '../use-route-buses.ts';
import { useSmoothBuses } from '../use-smooth-buses.ts';
import { type Bus, BusDetails } from './inspector.tsx';
import { BusesAsOf } from './live-status.tsx';
import { type Feature, point, type Position, setFeatures } from './map-overlay.ts';
import type { BusDirection } from '../bus-layers.ts';
import { useBusLayers } from './use-bus-layers.ts';
import { showPointerOver, useMap } from './use-map.ts';

/** What a click can open, whichever is drawn on top. */
const CLICKABLE = ['stops', 'ends', 'own-buses', 'own-buses-bodies'];
const NO_BUSES: readonly Bus[] = [];

export type RouteMapStop = {
  readonly name: string;
  readonly stop_code: string | null;
  readonly latitude: number;
  readonly longitude: number;
};

export type RouteMapDirection = BusDirection & {
  readonly label: string;
  readonly path: readonly Position[];
  readonly stops: readonly RouteMapStop[];
};

export function RouteMap({
  language,
  mode,
  route,
  agency,
  showLiveBuses,
  directions,
  selected,
  onSelect,
}: {
  language: Language;
  mode: 'o-train' | 'bus' | 'other';
  route: string;
  agency: RouteDirection['agency'];
  /** Whether to ask where the buses of the shown direction are now. */
  showLiveBuses: boolean;
  directions: readonly RouteMapDirection[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const copy = COPY[language];
  const fittedKeyRef = useRef<string | null>(null);
  const popupRef = useRef<Popup | null>(null);

  const active = directions[selected] ?? directions[0];
  const [smooth, toggleSmooth] = useSmoothBuses();
  const { answer, buses, tracks } = useRouteBuses(showLiveBuses && active ? { route, agency, shown: active, listed: directions } : null, smooth);
  const [picked, setPicked] = useState<{
    readonly popup: Popup;
    readonly content: HTMLElement;
    readonly bus: Bus;
    /** The bus in the last reply that had positions, or undefined if it was not among this direction's buses. */
    readonly latest: Bus | undefined;
  } | null>(null);
  if (picked && answer.status === 'ready' && answer.answer.live_check.status === 'checked') {
    const latest = buses.find((bus) => bus.trip_id === picked.bus.trip_id && bus.bus_number === picked.bus.bus_number);
    if (latest !== picked.latest) setPicked({ ...picked, latest });
  }
  const pickedNow = picked?.latest;

  const { container, map, styleVersion, trouble, theme } = useMap({ camera: { center: [-75.697, 45.421], zoom: 12 }, controls: copy.mapControls, setUp: openOnClick });

  const { drawnBus } = useBusLayers({ map, styleVersion, theme, ownBuses: buses, otherBuses: NO_BUSES, tracks, onDrawn: keepPopupOnBus });
  function keepPopupOnBus() {
    if (picked && pickedNow) picked.popup.setLngLat(drawnBus(pickedNow).position);
  }
  // Once its text is in, because the popup chooses the side with room for it.
  const placePopup = useEffectEvent(keepPopupOnBus);
  useEffect(() => placePopup(), [picked]);
  const opened = picked?.popup;
  // A tall popup can fit on neither side of its bus on a short map, so the map makes room for it, once.
  useEffect(() => {
    if (map && opened) panIntoView(map, opened);
  }, [map, opened]);

  const showBus = useEffectEvent((created: MapLibre, tripId: unknown) => {
    const bus = buses.find(({ trip_id }) => trip_id === tripId);
    if (!bus) return;
    const content = document.createElement('div');
    popupRef.current?.remove();
    const popup = new Popup({ closeButton: true, maxWidth: '280px' }).setLngLat(drawnBus(bus).position).setDOMContent(content).addTo(created);
    popup.on('close', () => setPicked((last) => (last?.popup === popup ? null : last)));
    popupRef.current = popup;
    setPicked({ popup, content, bus, latest: bus });
  });

  function openOnClick(created: MapLibre) {
    const showStop = (coordinates: Position, props: { name?: unknown; code?: unknown }) => {
      const name = typeof props.name === 'string' ? props.name : '';
      const code = typeof props.code === 'string' && props.code ? props.code : null;
      const content = document.createElement('div');
      content.className = 'route-stop-popup';
      const title = document.createElement('strong');
      title.textContent = stopName(name, language);
      content.appendChild(title);
      if (code) {
        const meta = document.createElement('span');
        meta.className = 'quiet';
        meta.textContent = copy.stopNumber(code);
        content.appendChild(meta);
        const link = document.createElement('a');
        link.href = `/${language}/departures?stop=${encodeURIComponent(code)}`;
        link.textContent = copy.viewDepartures;
        content.appendChild(link);
      }
      popupRef.current?.remove();
      popupRef.current = new Popup({ closeButton: true, maxWidth: '240px' }).setLngLat(coordinates).setDOMContent(content).addTo(created);
    };

    created.on('click', CLICKABLE, (event) => {
      const feature = event.features?.[0];
      if (!feature || feature.geometry.type !== 'Point') return;
      if (feature.source === 'own-buses') return showBus(created, feature.properties.id);
      const [lon, lat] = feature.geometry.coordinates;
      if (lon === undefined || lat === undefined) return;
      showStop([lon, lat], feature.properties ?? {});
    });
    showPointerOver(created, CLICKABLE);

    return () => {
      popupRef.current?.remove();
      popupRef.current = null;
    };
  }

  useEffect(() => {
    if (!map) return;
    if (!active || active.stops.length === 0) {
      fittedKeyRef.current = null;
      popupRef.current?.remove();
      setFeatures(map, 'legs', []);
      setFeatures(map, 'stops', []);
      setFeatures(map, 'ends', []);
      return;
    }
    const colour = routeColour({ mode, route });
    const legFeatures: Feature[] =
      active.path.length >= 2
        ? [
            {
              type: 'Feature',
              geometry: { type: 'LineString', coordinates: [...active.path] },
              properties: { kind: 'ride', colour },
            },
          ]
        : [];
    const lastIndex = active.stops.length - 1;
    const stopFeatures: Feature[] = active.stops.map((stop) =>
      point([stop.longitude, stop.latitude], {
        name: stop.name,
        code: stop.stop_code ?? '',
      }),
    );
    const first = active.stops[0]!;
    const last = active.stops[lastIndex]!;
    const endFeatures: Feature[] = [
      point([first.longitude, first.latitude], { icon: 'start', name: first.name, code: first.stop_code ?? '' }),
      ...(lastIndex > 0 ? [point([last.longitude, last.latitude], { icon: 'end', name: last.name, code: last.stop_code ?? '' })] : []),
    ];
    setFeatures(map, 'legs', legFeatures);
    setFeatures(map, 'stops', stopFeatures);
    setFeatures(map, 'ends', endFeatures);

    const fitKey = `${mode}:${route}:${selected}`;
    if (fittedKeyRef.current !== fitKey) {
      fittedKeyRef.current = fitKey;
      popupRef.current?.remove();
      const bounds = new LngLatBounds([first.longitude, first.latitude], [first.longitude, first.latitude]);
      for (const stop of active.stops) bounds.extend([stop.longitude, stop.latitude]);
      for (const pos of active.path) bounds.extend(pos);
      map.fitBounds(bounds, { padding: 48, maxZoom: 14, duration: 0 });
    }
  }, [map, active, mode, route, selected, styleVersion]);

  if (!active) return null;

  return (
    <section className="route-map-section" aria-label={copy.routeMap}>
      <div className="route-map-head">
        <h2>{copy.routeMap}</h2>
        <span className="quiet">{copy.routeMapStops(active.stops.length)}</span>
      </div>
      {directions.length > 1 && (
        <div className="route-map-directions" role="group" aria-label={copy.routeMapDirection}>
          {directions.map((direction, index) => (
            <button key={`${direction.label}-${index}`} type="button" aria-pressed={index === selected} onClick={() => onSelect(index)}>
              {direction.label}
            </button>
          ))}
        </div>
      )}
      <div className="route-map-canvas" ref={container} />
      {showLiveBuses && (
        <div className="route-map-buses">
          <label>
            <input type="checkbox" checked={smooth} onChange={toggleSmooth} /> {copy.smoothBuses}
          </label>
          <p className="quiet" role="status">
            <BusesAsOf answer={answer} />
          </p>
        </div>
      )}
      {picked &&
        createPortal(
          <BusDetails bus={picked.bus} now={pickedNow} estimated={!!pickedNow && trackOf(tracks, pickedNow) !== undefined} onClose={null} backLabel={copy.close} />,
          picked.content,
        )}
      {trouble && (
        <p className="map-trouble" data-trouble={trouble}>
          {copy.mapUnsupported}
        </p>
      )}
    </section>
  );
}

/** Moves the map the least that shows the whole popup, or its top left when the map is too small for all of it. */
function panIntoView(map: MapLibre, popup: Popup) {
  const element = popup.getElement();
  if (!element) return;
  const view = map.getContainer().getBoundingClientRect();
  const box = element.getBoundingClientRect();
  const margin = 8;
  const over = (start: number, end: number, from: number, to: number) => (start < from ? start - from : end > to ? Math.min(end - to, start - from) : 0);
  const x = over(box.left, box.right, view.left + margin, view.right - margin);
  const y = over(box.top, box.bottom, view.top + margin, view.bottom - margin);
  if (x !== 0 || y !== 0) map.panBy([x, y]);
}
