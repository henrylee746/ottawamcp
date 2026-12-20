'use client';

import { type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useState } from 'react';
import { clampPanelWidth, maxPanelWidth, PANEL_MIN } from '../panel-width.ts';

const WIDE_SCREEN = '(min-width: 900px)';

function readStoredWidth(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredWidth(key: string, width: number): void {
  try {
    localStorage.setItem(key, String(width));
  } catch {
    // Storage may be unavailable in restricted browsing contexts.
  }
}

export function useResizablePanel(containerRef: RefObject<HTMLDivElement | null>, storageKey: string, panelSelector: string) {
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  const [panelBounds, setPanelBounds] = useState<{ max: number; value: number } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const raw = readStoredWidth(storageKey);
    if (raw !== null) {
      const stored = Number(raw);
      if (Number.isFinite(stored)) setPanelWidth(clampPanelWidth(stored, container.clientWidth));
    }
    const syncBounds = () => {
      const max = maxPanelWidth(container.clientWidth);
      const rendered = container.querySelector(panelSelector)?.getBoundingClientRect().width;
      const value = rendered ? clampPanelWidth(rendered, container.clientWidth) : PANEL_MIN;
      setPanelBounds({ max, value });
      setPanelWidth((prev) => (prev === null ? null : clampPanelWidth(prev, container.clientWidth)));
    };
    syncBounds();
    const observer = new ResizeObserver(syncBounds);
    observer.observe(container);
    return () => observer.disconnect();
  }, [containerRef, storageKey, panelSelector]);

  function resizeBy(next: number) {
    const container = containerRef.current;
    if (!container) return;
    const width = clampPanelWidth(next, container.clientWidth);
    setPanelWidth(width);
    writeStoredWidth(storageKey, width);
  }

  function onPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!window.matchMedia(WIDE_SCREEN).matches) return;
    const container = containerRef.current;
    const handle = event.currentTarget;
    if (!container) return;
    event.preventDefault();
    const originX = event.clientX;
    const origin = container.querySelector(panelSelector)?.getBoundingClientRect().width ?? PANEL_MIN;
    handle.setPointerCapture(event.pointerId);
    const move = (pointer: PointerEvent) => resizeBy(origin + pointer.clientX - originX);
    const stop = (pointer: PointerEvent) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
      resizeBy(origin + pointer.clientX - originX);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    const container = containerRef.current;
    const current = container?.querySelector(panelSelector)?.getBoundingClientRect().width ?? panelWidth ?? PANEL_MIN;
    event.preventDefault();
    resizeBy(current + (event.key === 'ArrowRight' ? 24 : -24));
  }

  const style: CSSProperties | undefined = panelWidth === null ? undefined : ({ '--panel-width': `${panelWidth}px` } as CSSProperties);
  return {
    style,
    sliderProps: {
      role: 'slider' as const,
      'aria-valuemin': PANEL_MIN,
      'aria-valuemax': panelBounds?.max,
      'aria-valuenow': panelWidth ?? panelBounds?.value,
      'aria-orientation': 'horizontal' as const,
      onPointerDown,
      onKeyDown,
    },
  };
}
