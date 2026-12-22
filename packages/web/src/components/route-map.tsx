'use client';

import { LngLatBounds, type Map as MapLibre, Popup } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { routeColour } from '../route-colour.ts';
import { stopName } from '../stop-name.ts';
import { type Feature, point, type Position, setFeatures } from './map-overlay.ts';
import { showPointerOver, useMap } from './use-map.ts';

export type RouteMapStop = {
  readonly name: string;
  readonly stop_code: string | null;
  readonly latitude: number;
  readonly longitude: number;
};

export type RouteMapDirection = {
  readonly label: string;
  readonly path: readonly Position[];
  readonly stops: readonly RouteMapStop[];
};

export function RouteMap({
  language,
  mode,
  route,
  directions,
  selected,
  onSelect,
}: {
  language: Language;
  mode: 'o-train' | 'bus' | 'other';
  route: string;
  directions: readonly RouteMapDirection[];
  selected: number;
  onSelect: (index: number) => void;
}) {
  const copy = COPY[language];
  const fittedKeyRef = useRef<string | null>(null);
  const popupRef = useRef<Popup | null>(null);

  const active = directions[selected] ?? directions[0];
  const { container, map, styleVersion, trouble } = useMap({ camera: { center: [-75.697, 45.421], zoom: 12 }, controls: copy.mapControls, setUp: showStopsOnClick });

  function showStopsOnClick(created: MapLibre) {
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

    for (const layer of ['stops', 'ends'] as const) {
      created.on('click', layer, (event) => {
        const feature = event.features?.[0];
        if (!feature || feature.geometry.type !== 'Point') return;
        const [lon, lat] = feature.geometry.coordinates;
        if (lon === undefined || lat === undefined) return;
        showStop([lon, lat], feature.properties ?? {});
      });
    }
    showPointerOver(created, ['stops', 'ends']);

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
      {trouble && (
        <p className="map-trouble" data-trouble={trouble}>
          {copy.mapUnsupported}
        </p>
      )}
    </section>
  );
}
