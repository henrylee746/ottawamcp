'use client';

import { LngLatBounds } from 'maplibre-gl';
import type { BusNotice } from '@ottawamcp/server';
import { useEffect, useRef } from 'react';
import { busBody, busImage, point, setFeatures } from './map-overlay.ts';
import { useMap } from './use-map.ts';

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
  controls,
  unsupportedLabel,
}: {
  place: BoardPlace | null;
  buses: readonly BoardBus[];
  controls: Record<string, string>;
  unsupportedLabel: string;
}) {
  const { container, map, styleVersion, trouble, theme } = useMap({ camera: { center: [-75.697, 45.421], zoom: 13 }, controls });
  const fittedKeyRef = useRef<string | null>(null);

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
    <>
      <div ref={container} />
      {trouble && (
        <p className="map-trouble" data-trouble={trouble}>
          {unsupportedLabel}
        </p>
      )}
    </>
  );
}
