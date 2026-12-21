export type SheetSnap = 'map' | 'split' | 'details';

/** Fraction of the viewport height covered by the bottom sheet on mobile. */
export const SHEET_HEIGHTS: Record<SheetSnap, number> = {
  map: 22,
  split: 50,
  details: 88,
};

export const SHEET_MIN_PCT = 18;
export const SHEET_MAX_PCT = 92;

const ORDER: readonly SheetSnap[] = ['map', 'split', 'details'];
const FLICK_PX = 40;

export function clampSheetPercent(percent: number): number {
  return Math.max(SHEET_MIN_PCT, Math.min(SHEET_MAX_PCT, percent));
}

/** Tap cycles Split -> Map -> Details -> Split so a single tap from Split shows more map first. */
export function nextSnap(current: SheetSnap): SheetSnap {
  if (current === 'split') return 'map';
  if (current === 'map') return 'details';
  return 'split';
}

export function stepSnap(current: SheetSnap, delta: -1 | 1): SheetSnap {
  const index = ORDER.indexOf(current);
  return ORDER[Math.max(0, Math.min(ORDER.length - 1, index + delta))]!;
}

/** Picks the snap point after a drag, biasing one step in the flick direction when dragged past `FLICK_PX`. */
export function snapAfterDrag(startSnap: SheetSnap, currentPct: number, deltaYPx: number): SheetSnap {
  if (Math.abs(deltaYPx) >= FLICK_PX) {
    const step = deltaYPx > 0 ? 1 : -1;
    const candidate = stepSnap(startSnap, step);
    const startPct = SHEET_HEIGHTS[startSnap];
    const movingPastHalf = deltaYPx > 0 ? currentPct > startPct + 4 : currentPct < startPct - 4;
    if (movingPastHalf && candidate !== startSnap) return candidate;
  }
  let best: SheetSnap = 'split';
  let bestDistance = Math.abs(SHEET_HEIGHTS[best] - currentPct);
  for (const snap of ORDER) {
    const distance = Math.abs(SHEET_HEIGHTS[snap] - currentPct);
    if (distance < bestDistance) {
      best = snap;
      bestDistance = distance;
    }
  }
  return best;
}

/** Zooming in or out on the map drops Split down to Map view, matching Google Maps. */
export function snapOnUserZoom(current: SheetSnap): SheetSnap {
  return current === 'split' ? 'map' : current;
}
