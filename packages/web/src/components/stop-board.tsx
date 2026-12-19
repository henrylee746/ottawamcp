'use client';

import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { BoardMap, type BoardBus, type BoardPlace } from './board-map.tsx';
import { boardInput, isBoardTool, toBoardResult } from '../departures-board.ts';
import type { Language } from '../language.ts';
import { COPY } from '../copy.ts';
import { clampPanelWidth, maxPanelWidth, PANEL_MIN } from '../panel-width.ts';
import type { ToolReply } from '../tools/caller.ts';

const PANEL_WIDTH_KEY = 'ottawamcp-board-panel-width';
const WIDE_SCREEN = '(min-width: 900px)';

/** On a wide window the list fills its column. On a phone the page grows with the list. */
function fitFrame(frame: HTMLIFrameElement, contentHeight: number) {
  if (window.matchMedia(WIDE_SCREEN).matches) frame.style.height = '100%';
  else if (contentHeight > 0) frame.style.height = `${Math.ceil(contentHeight)}px`;
}

async function callBoardTool(language: Language, name: string, args: unknown): Promise<ReturnType<typeof toBoardResult>> {
  if (!isBoardTool(name) || args === null || typeof args !== 'object' || Array.isArray(args)) {
    return { isError: true, content: [{ type: 'text', text: COPY[language].boardToolUnavailable }] };
  }
  const response = await fetch('/api/tools', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tool: name, arguments: args }),
  });
  const reply = (await response.json()) as ToolReply;
  return toBoardResult(reply, language === 'en' ? undefined : COPY[language].errors);
}

function record(name: string, result: ReturnType<typeof toBoardResult>, stop: string, setPlace: (place: BoardPlace) => void, setBuses: (buses: BoardBus[]) => void) {
  if (!('structuredContent' in result) || result.structuredContent === null || typeof result.structuredContent !== 'object') return;
  const content = result.structuredContent as { stops?: { stop_code?: string; name?: string; latitude?: number; longitude?: number }[]; buses?: BoardBus[] };
  if (name === 'find_stop') {
    const found = content.stops?.find((item) => item.stop_code === stop) ?? content.stops?.[0];
    if (found && typeof found.latitude === 'number' && typeof found.longitude === 'number') {
      setPlace({ latitude: found.latitude, longitude: found.longitude, name: found.name ?? stop });
    }
  }
  if (name === 'live_buses' && Array.isArray(content.buses)) setBuses(content.buses.filter((bus) => typeof bus.latitude === 'number' && typeof bus.longitude === 'number'));
}

/** Hosts the departures-board HTML and draws its buses on a street map. */
export function StopBoard({ language, stop }: { language: Language; stop: string }) {
  const iframe = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<BoardPlace | null>(null);
  const [buses, setBuses] = useState<readonly BoardBus[]>([]);
  const [panelWidth, setPanelWidth] = useState<number | null>(null);
  const [panelBounds, setPanelBounds] = useState<{ max: number; value: number } | null>(null);
  const copy = COPY[language];

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const raw = localStorage.getItem(PANEL_WIDTH_KEY);
    if (raw !== null) {
      const stored = Number(raw);
      if (Number.isFinite(stored)) setPanelWidth(clampPanelWidth(stored, stage.clientWidth));
    }
    const syncBounds = () => {
      const max = maxPanelWidth(stage.clientWidth);
      const rendered = stage.querySelector('iframe')?.getBoundingClientRect().width;
      const value = rendered ? clampPanelWidth(rendered, stage.clientWidth) : PANEL_MIN;
      setPanelBounds({ max, value });
      setPanelWidth((prev) => (prev === null ? null : clampPanelWidth(prev, stage.clientWidth)));
    };
    syncBounds();
    const observer = new ResizeObserver(syncBounds);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  function resizeBy(next: number) {
    const stage = stageRef.current;
    if (!stage) return;
    const width = clampPanelWidth(next, stage.clientWidth);
    setPanelWidth(width);
    localStorage.setItem(PANEL_WIDTH_KEY, String(width));
  }

  function startResize(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!window.matchMedia(WIDE_SCREEN).matches) return;
    const stage = stageRef.current;
    const handle = event.currentTarget;
    if (!stage) return;
    event.preventDefault();
    const originX = event.clientX;
    const origin = stage.querySelector('iframe')?.getBoundingClientRect().width ?? PANEL_MIN;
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

  useEffect(() => {
    setPlace(null);
    setBuses([]);
  }, [stop]);

  useEffect(() => {
    const frame = iframe.current;
    if (!frame) return;

    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const message = event.data as {
        jsonrpc?: string;
        id?: number;
        method?: string;
        params?: { name?: string; arguments?: unknown; height?: number };
      };
      if (!message || message.jsonrpc !== '2.0' || !frame.contentWindow) return;
      if (message.method === 'ui/notifications/size-changed') {
        const height = message.params?.height;
        if (typeof height === 'number' && height > 0) fitFrame(frame, height);
        return;
      }
      if (message.method === 'ui/initialize') {
        const input = boardInput(stop, language);
        frame.contentWindow.postMessage(
          { jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2026-01-26', hostCapabilities: { serverTools: {} }, hostContext: { theme: 'light' } } },
          '*',
        );
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ottawamcp/host-map' }, '*');
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: input } }, '*');
        void callBoardTool(language, 'next_departures', input).then((result) => {
          frame.contentWindow?.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: result }, '*');
        });
        return;
      }
      if (message.method === 'tools/call' && typeof message.id === 'number') {
        const name = message.params?.name ?? '';
        void callBoardTool(language, name, message.params?.arguments).then((result) => {
          record(name, result, stop, setPlace, setBuses);
          frame.contentWindow?.postMessage({ jsonrpc: '2.0', id: message.id, result }, '*');
        });
      }
    };

    const onWideChange = () => fitFrame(frame, frame.contentDocument?.documentElement.getBoundingClientRect().height ?? 0);
    const wide = window.matchMedia(WIDE_SCREEN);
    wide.addEventListener('change', onWideChange);
    window.addEventListener('message', onMessage);
    frame.src = '/api/departures-board';
    return () => {
      wide.removeEventListener('change', onWideChange);
      window.removeEventListener('message', onMessage);
      frame.src = 'about:blank';
    };
  }, [language, stop]);

  const stageStyle: CSSProperties | undefined = panelWidth === null ? undefined : ({ '--panel-width': `${panelWidth}px` } as CSSProperties);
  return (
    <div className="board-stage" ref={stageRef} style={stageStyle}>
      <iframe ref={iframe} title={copy.departures} />
      <button
        type="button"
        className="panel-resize"
        role="slider"
        aria-label={copy.boardPanelWidth}
        aria-valuemin={PANEL_MIN}
        aria-valuemax={panelBounds?.max}
        aria-valuenow={panelWidth ?? panelBounds?.value}
        aria-orientation="horizontal"
        onPointerDown={startResize}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          const stage = stageRef.current;
          const current = stage?.querySelector('iframe')?.getBoundingClientRect().width ?? panelWidth ?? PANEL_MIN;
          event.preventDefault();
          resizeBy(current + (event.key === 'ArrowRight' ? 24 : -24));
        }}
      />
      <BoardMap place={place} buses={buses} label={copy.whereBuses} controls={copy.mapControls} />
    </div>
  );
}
