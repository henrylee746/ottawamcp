const PANEL_MIN = 320;

/** Largest panel width that still leaves at least half the screen for the map. */
export function maxPanelWidth(appWidth: number): number {
  return Math.max(PANEL_MIN, Math.floor(appWidth / 2));
}

/** Keeps a dragged trip panel wide enough to use and leaves at least half the screen for the map. */
export function clampPanelWidth(width: number, appWidth: number): number {
  return Math.round(Math.min(maxPanelWidth(appWidth), Math.max(PANEL_MIN, width)));
}

export { PANEL_MIN };
