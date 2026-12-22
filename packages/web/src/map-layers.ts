export type Layers = { readonly events: boolean; readonly lots: boolean; readonly parkAndCycle: boolean; readonly ocBuses: boolean; readonly stoBuses: boolean };

export const DEFAULT_LAYERS: Layers = { events: true, lots: false, parkAndCycle: false, ocBuses: false, stoBuses: false };

export const LAYERS_KEY = 'ottawamcp-map-layers';

/** The layers in `text`, with the default for any that are missing or not a boolean. */
export function parseLayers(text: string | null): Layers {
  let stored: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(text ?? 'null');
    if (typeof value === 'object' && value !== null) stored = value as Record<string, unknown>;
  } catch {
    // Something else wrote the key.
  }
  const one = (name: keyof Layers) => (typeof stored[name] === 'boolean' ? stored[name] : DEFAULT_LAYERS[name]);
  return { events: one('events'), lots: one('lots'), parkAndCycle: one('parkAndCycle'), ocBuses: one('ocBuses'), stoBuses: one('stoBuses') };
}

/** Storage can be blocked, as in some private windows. */
export function readLayers(): Layers {
  try {
    return parseLayers(window.sessionStorage.getItem(LAYERS_KEY));
  } catch {
    return DEFAULT_LAYERS;
  }
}

export function writeLayers(layers: Layers): void {
  try {
    window.sessionStorage.setItem(LAYERS_KEY, JSON.stringify(layers));
  } catch {
    // The layers then last only as long as the page.
  }
}
