'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { GPUInitializationError, LngLatBounds, Map as MapLibre, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { addOverlay, busBody, busImage, point, setFeatures } from './map-overlay.ts';

setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

const STYLE = 'https://tiles.openfreemap.org/styles/positron';

export type BoardPlace = { readonly latitude: number; readonly longitude: number; readonly name: string };
export type BoardBus = {
  readonly trip_id: string;
  readonly route: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly bearing: number | null;
};

/** Street map of one stop and the buses from the departures board. */
export function BoardMap({
  place,
  buses,
  label,
  controls,
  unsupportedLabel,
}: {
  place: BoardPlace | null;
  buses: readonly BoardBus[];
  label: string;
  controls: Record<string, string>;
  unsupportedLabel: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    let created: MapLibre;
    try {
      created = new MapLibre({ container: node, style: STYLE, center: [-75.697, 45.421], zoom: 13, locale: controls, dragRotate: false, pitchWithRotate: false });
    } catch (error) {
      if (!(error instanceof GPUInitializationError)) throw error;
      setUnsupported(true);
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    created.on('style.load', () => {
      addOverlay(created);
      setMap(created);
    });
    return () => {
      created.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map) return;
    if (!place) {
      setFeatures(map, 'ends', []);
      setFeatures(map, 'own-buses', []);
      return;
    }
    setFeatures(map, 'ends', [point([place.longitude, place.latitude], { icon: 'start' })]);
    const fontFamily = getComputedStyle(map.getContainer()).fontFamily;
    setFeatures(
      map,
      'own-buses',
      buses.map((bus) =>
        point([bus.longitude, bus.latitude], {
          id: bus.trip_id,
          body: busBody(bus.trip_id),
          icon: busImage(map, bus.route, true, fontFamily),
          scale: 1,
          ...(bus.bearing !== null && { bearing: bus.bearing }),
        }),
      ),
    );
    const bounds = new LngLatBounds([place.longitude, place.latitude], [place.longitude, place.latitude]);
    for (const bus of buses) bounds.extend([bus.longitude, bus.latitude]);
    map.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 0 });
  }, [map, place, buses]);

  return (
    <section className="board-map" aria-label={label}>
      <h2>{label}</h2>
      <div ref={container} />
      {unsupported && (
        <p className="map-trouble" data-trouble="unsupported">
          {unsupportedLabel}
        </p>
      )}
    </section>
  );
}
