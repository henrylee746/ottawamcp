export type Layers = { readonly events: boolean; readonly lots: boolean; readonly parkAndCycle: boolean; readonly ocBuses: boolean; readonly stoBuses: boolean };

export const DEFAULT_LAYERS: Layers = { events: true, lots: false, parkAndCycle: false, ocBuses: false, stoBuses: false };

export const LAYERS_KEY = 'ottawamcp-map-layers';

export function parseLayers(text: string | null): Layers {
  let stored: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (typeof value === 'object' && value !== null) stored = value as Record<string, unknown>;
  } catch {}
  const one = (name: keyof Layers) => (typeof stored[name] === 'boolean' ? stored[name] : DEFAULT_LAYERS[name]);
  return { events: one('events'), lots: one('lots'), parkAndCycle: one('parkAndCycle'), ocBuses: one('ocBuses'), stoBuses: one('stoBuses') };
}

let written: Layers | null = null;

/** Storage can be blocked, as in some private windows, and then the layers last as long as the page. */
export function readLayers(): Layers {
  try {
    return parseLayers(window.sessionStorage.getItem(LAYERS_KEY));
  } catch {
    return written ?? DEFAULT_LAYERS;
  }
}

export function writeLayers(layers: Layers): void {
  written = layers;
  try {
    window.sessionStorage.setItem(LAYERS_KEY, JSON.stringify(layers));
  } catch {}
}
