'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { GPUInitializationError, LngLatBounds, Map as MapLibre, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import type { BusNotice } from '@ottawamcp/server';
import { useEffect, useRef, useState } from 'react';
import { translateAttribution } from '../map-attribution.ts';
import { mapStyleUrl, parseTheme } from '../theme.ts';
import { addOverlay, busBody, busImage, point, setFeatures } from './map-overlay.ts';
import { useTheme } from './theme.tsx';

setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

export type BoardPlace = { readonly latitude: number; readonly longitude: number; readonly name: string };
export type BoardBus = {
  readonly trip_id: string;
  readonly route: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly bearing: number | null;
  readonly bus_notice?: BusNotice | null;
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
  const { theme } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const appliedThemeRef = useRef(theme);
  const fittedKeyRef = useRef<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const [unsupported, setUnsupported] = useState(false);

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const initialTheme = parseTheme(document.documentElement.dataset.theme) ?? themeRef.current;
    themeRef.current = initialTheme;
    appliedThemeRef.current = initialTheme;
    let created: MapLibre;
    try {
      created = new MapLibre({ container: node, style: mapStyleUrl(initialTheme), center: [-75.697, 45.421], zoom: 13, locale: controls, dragRotate: false, pitchWithRotate: false });
    } catch (error) {
      if (!(error instanceof GPUInitializationError)) throw error;
      setUnsupported(true);
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const stopTranslating = translateAttribution(node);
    created.on('style.load', () => {
      addOverlay(created, themeRef.current);
      setMap(created);
      setStyleVersion((version) => version + 1);
    });
    return () => {
      stopTranslating();
      created.remove();
      setMap(null);
    };
  }, []);

  useEffect(() => {
    if (!map || appliedThemeRef.current === theme) return;
    appliedThemeRef.current = theme;
    map.setStyle(mapStyleUrl(theme), { diff: false });
  }, [map, theme]);

  useEffect(() => {
    if (!map) return;
    if (!place) {
      fittedKeyRef.current = null;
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
          icon: busImage(map, bus.route, true, fontFamily, theme),
          scale: 1,
          ...(bus.bearing !== null && { bearing: bus.bearing }),
          ...(bus.bus_notice?.state === 'stuck' && { stuck: true }),
        }),
      ),
    );
    const fitKey = `${place.latitude},${place.longitude}|${buses.map((bus) => `${bus.trip_id}:${bus.latitude},${bus.longitude}`).join(';')}`;
    if (fittedKeyRef.current !== fitKey) {
      fittedKeyRef.current = fitKey;
      const bounds = new LngLatBounds([place.longitude, place.latitude], [place.longitude, place.latitude]);
      for (const bus of buses) bounds.extend([bus.longitude, bus.latitude]);
      map.fitBounds(bounds, { padding: 64, maxZoom: 15, duration: 0 });
    }
  }, [map, place, buses, styleVersion, theme]);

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
