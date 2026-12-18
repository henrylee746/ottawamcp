const PANEL_MIN = 320;

/** Keeps a dragged trip panel wide enough to use and leaves at least half the screen for the map. */
export function clampPanelWidth(width: number, appWidth: number): number {
  const max = Math.max(PANEL_MIN, Math.floor(appWidth / 2));
  return Math.round(Math.min(max, Math.max(PANEL_MIN, width)));
}

export { PANEL_MIN };
