import type { Map as MapLibre } from 'maplibre-gl';
import { useEffect, useEffectEvent, useRef } from 'react';
import { type Drawn, play, trackOf, type Tracks } from '../bus-track.ts';
import { serverNow } from '../server-clock.ts';
import type { Theme } from '../theme.ts';
import type { Bus } from './inspector.tsx';
import { busBody, busImage, type Feature, point, type Position, setFeatures, type SourceName } from './map-overlay.ts';

/** How often a bus with an estimated position moves on the map. */
const MOVE_MS = 250;

type Options = {
  readonly map: MapLibre | null;
  readonly styleVersion: number;
  readonly theme: Theme;
  /** Drawn larger, and at every zoom. */
  readonly ownBuses: readonly Bus[];
  readonly otherBuses: readonly Bus[];
  /** The estimated movement of the buses. One without a track stays at its report. */
  readonly tracks: Tracks;
  /** Called each time the buses have been drawn, for what has to stay with one of them. */
  readonly onDrawn: (map: MapLibre) => void;
};

const busKey = (bus: Bus) => `${bus.trip_id} ${bus.bus_number}`;

/** Draws buses on the map and moves those with a track. */
export function useBusLayers({ map, styleVersion, theme, ownBuses, otherBuses, tracks, onDrawn }: Options) {
  const drawnRef = useRef(new Map<string, Drawn>());
  /** Where `bus` is drawn now, remembered so that it can wait there for its track to catch up. */
  function drawnBus(bus: Bus): { position: Position; bearing: number | null } {
    const track = trackOf(tracks, bus);
    if (!track) return { position: [bus.longitude, bus.latitude], bearing: bus.bearing };
    const key = busKey(bus);
    const drawn = play(track, serverNow() / 1000, drawnRef.current.get(key));
    drawnRef.current.set(key, drawn);
    return { position: drawn.position, bearing: drawn.bearing ?? bus.bearing };
  }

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
    onDrawn(shown);
  });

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
      timer = setInterval(() => drawBuses(map, fontFamily, true), MOVE_MS);
    });
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [map, ownBuses, otherBuses, tracks, styleVersion, theme]);

  return { drawnBus, paint };
}
