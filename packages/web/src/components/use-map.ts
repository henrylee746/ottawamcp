import 'maplibre-gl/dist/maplibre-gl.css';
import { GPUInitializationError, Map as MapLibre, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { translateAttribution } from '../map-attribution.ts';
import { blankMapStyle, mapStyleUrl, parseTheme } from '../theme.ts';
import { addOverlay, type Position } from './map-overlay.ts';
import { useTheme } from './theme.tsx';

setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString());

type Options = {
  readonly camera: { readonly center: Position; readonly zoom: number };
  readonly controls: Record<string, string>;
  /** Draws the overlay on a plain ground, and reports it, when the street map does not load. */
  readonly withoutBackground?: boolean;
  /** Adds listeners to the new map. What it returns runs before the map is removed. */
  readonly setUp?: (map: MapLibre) => (() => void) | void;
};

/** A street map in `container` with the overlay on it, in the page's theme. `styleVersion` grows with each loaded style, which comes without the overlay's features. */
export function useMap({ camera, controls, withoutBackground = false, setUp }: Options) {
  const { theme } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const appliedThemeRef = useRef(theme);
  const styledRef = useRef(false);
  const fallbackRef = useRef(false);
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const [styleVersion, setStyleVersion] = useState(0);
  const [trouble, setTrouble] = useState<'unsupported' | 'no-background' | null>(null);

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const initialTheme = parseTheme(document.documentElement.dataset.theme) ?? themeRef.current;
    themeRef.current = initialTheme;
    appliedThemeRef.current = initialTheme;
    styledRef.current = false;
    fallbackRef.current = false;
    let created: MapLibre;
    try {
      created = new MapLibre({ container: node, style: mapStyleUrl(initialTheme), ...camera, locale: controls, dragRotate: false, pitchWithRotate: false });
    } catch (error) {
      if (!(error instanceof GPUInitializationError)) throw error;
      setTrouble('unsupported');
      return;
    }
    created.touchZoomRotate.disableRotation();
    created.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const stopTranslating = translateAttribution(node);
    created.on('style.load', () => {
      styledRef.current = true;
      addOverlay(created, themeRef.current);
      setMap(created);
      setStyleVersion((version) => version + 1);
    });
    if (withoutBackground) {
      created.on('error', (event) => {
        if (!styledRef.current && !fallbackRef.current) {
          fallbackRef.current = true;
          created.setStyle(blankMapStyle(themeRef.current), { diff: false });
        }
        if (!styledRef.current || 'sourceId' in event) setTrouble('no-background');
      });
    }
    const tearDown = setUp?.(created);
    return () => {
      tearDown?.();
      stopTranslating();
      created.remove();
      setMap(null);
    };
  }, [controls]);

  useEffect(() => {
    if (!map || appliedThemeRef.current === theme) return;
    appliedThemeRef.current = theme;
    styledRef.current = false;
    fallbackRef.current = false;
    map.setStyle(mapStyleUrl(theme), { diff: false });
  }, [map, theme]);

  return { container, map, styleVersion, trouble, theme };
}

/** Shows that the symbols of `layers` can be clicked. */
export function showPointerOver(map: MapLibre, layers: readonly string[]) {
  for (const layer of layers) {
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'));
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''));
  }
}
