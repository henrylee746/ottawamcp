'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import type { BoardBus, BoardPlace } from './board-map.tsx';
import { boardInput, isBoardTool, toBoardResult } from '../departures-board.ts';
import type { Language } from '../language.ts';
import { COPY } from '../copy.ts';
import { parseTheme } from '../theme.ts';
import type { ToolReply } from '../tools/caller.ts';
import { postTool } from '../tools/client.ts';
import { useTheme } from './theme.tsx';
import { useResizablePanel } from './use-resizable-panel.ts';

const BoardMap = dynamic(() => import('./board-map.tsx').then((mod) => mod.BoardMap), { ssr: false, loading: () => <div /> });

const PANEL_WIDTH_KEY = 'ottawamcp-board-panel-width';
/** A little narrower than Letter or A4 between their margins, so that lines wrap at least as much as on paper. */
const PAPER_WIDTH = '640px';
const NO_BUSES: readonly BoardBus[] = [];

function measureForPaper(frame: HTMLIFrameElement) {
  const board = frame.contentDocument?.documentElement;
  if (!board) return;
  frame.style.width = PAPER_WIDTH;
  frame.style.setProperty('--paper-height', `${Math.ceil(board.getBoundingClientRect().height)}px`);
  frame.style.width = '';
}

async function callBoardTool(
  language: Language,
  name: string,
  args: unknown,
  signal: AbortSignal,
): Promise<ReturnType<typeof toBoardResult>> {
  if (!isBoardTool(name) || args === null || typeof args !== 'object' || Array.isArray(args)) {
    return { isError: true, content: [{ type: 'text', text: COPY[language].boardToolUnavailable }] };
  }
  try {
    const reply = (await (await postTool(name, args, signal)).json()) as ToolReply;
    return toBoardResult(reply, language === 'en' ? { RATE_LIMITED: COPY.en.errors.RATE_LIMITED } : COPY[language].errors);
  } catch {
    return { isError: true, content: [{ type: 'text', text: COPY[language].boardToolUnavailable }] };
  }
}

type MapState = {
  readonly setPlace: (place: BoardPlace) => void;
  readonly setCheckedBuses: (buses: BoardBus[] | null) => void;
  readonly setListsBus: (listsBus: boolean) => void;
};

function record(name: string, result: ReturnType<typeof toBoardResult>, stop: string, { setPlace, setCheckedBuses, setListsBus }: MapState) {
  if (!('structuredContent' in result) || result.structuredContent === null || typeof result.structuredContent !== 'object') return;
  const content = result.structuredContent as {
    stops?: { stop_code?: string; name?: string; latitude?: number; longitude?: number }[];
    buses?: BoardBus[];
    live_check?: { status?: string };
    departures?: { mode?: string }[];
  };
  if (name === 'next_departures' && Array.isArray(content.departures)) setListsBus(content.departures.some((departure) => departure.mode === 'bus'));
  if (name === 'find_stop') {
    const found = content.stops?.find((item) => item.stop_code === stop) ?? content.stops?.[0];
    if (found && typeof found.latitude === 'number' && typeof found.longitude === 'number') {
      setPlace({ latitude: found.latitude, longitude: found.longitude, name: found.name ?? stop });
    }
  }
  if (name === 'live_buses' && Array.isArray(content.buses)) {
    const placed = content.buses.filter((bus) => typeof bus.latitude === 'number' && typeof bus.longitude === 'number');
    setCheckedBuses(content.live_check?.status === 'unavailable' ? null : placed);
  }
}

/** Hosts the departures-board HTML and draws its buses on a street map. */
export function StopBoard({ language, stop }: { language: Language; stop: string }) {
  const { theme } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const iframe = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<BoardPlace | null>(null);
  const [checkedBuses, setCheckedBuses] = useState<readonly BoardBus[] | null>(null);
  const [listsBus, setListsBus] = useState(false);
  const panel = useResizablePanel(stageRef, PANEL_WIDTH_KEY, 'iframe');
  const copy = COPY[language];

  useEffect(() => {
    setPlace(null);
    setCheckedBuses(null);
    setListsBus(false);
  }, [stop]);

  useEffect(() => {
    iframe.current?.contentWindow?.postMessage(
      { jsonrpc: '2.0', method: 'ui/notifications/host-context-changed', params: { theme } },
      '*',
    );
  }, [theme]);

  useEffect(() => {
    const frame = iframe.current;
    if (!frame) return;
    const controller = new AbortController();
    let active = true;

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
        if (typeof height === 'number' && height > 0) frame.style.setProperty('--board-height', `${Math.ceil(height)}px`);
        return;
      }
      if (message.method === 'ui/initialize') {
        const input = boardInput(stop, language);
        const currentTheme = parseTheme(document.documentElement.dataset.theme) ?? themeRef.current;
        frame.contentWindow.postMessage(
          { jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2026-01-26', hostCapabilities: { serverTools: {} }, hostContext: { theme: currentTheme } } },
          '*',
        );
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ottawamcp/host-map' }, '*');
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: input } }, '*');
        void callBoardTool(language, 'next_departures', input, controller.signal).then((result) => {
          if (!active || controller.signal.aborted) return;
          record('next_departures', result, stop, { setPlace, setCheckedBuses, setListsBus });
          frame.contentWindow?.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: result }, '*');
        });
        return;
      }
      if (message.method === 'tools/call' && typeof message.id === 'number') {
        const name = message.params?.name ?? '';
        void callBoardTool(language, name, message.params?.arguments, controller.signal).then((result) => {
          if (!active || controller.signal.aborted) return;
          record(name, result, stop, { setPlace, setCheckedBuses, setListsBus });
          frame.contentWindow?.postMessage({ jsonrpc: '2.0', id: message.id, result }, '*');
        });
      }
    };

    const onBeforePrint = () => measureForPaper(frame);
    window.addEventListener('message', onMessage);
    window.addEventListener('beforeprint', onBeforePrint);
    frame.src = '/api/departures-board';
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener('message', onMessage);
      window.removeEventListener('beforeprint', onBeforePrint);
      frame.src = 'about:blank';
    };
  }, [language, stop]);

  return (
    <div className="board-stage" ref={stageRef} style={panel.style}>
      <iframe ref={iframe} title={copy.departures} />
      <button type="button" className="panel-resize" aria-label={copy.boardPanelWidth} {...panel.sliderProps} />
      <section className="board-map" aria-label={copy.whereBuses}>
        <h2>{copy.whereBuses}</h2>
        {listsBus && checkedBuses?.length === 0 && <p className="board-map-note">{copy.mapNoBus}</p>}
        <BoardMap place={place} buses={checkedBuses ?? NO_BUSES} controls={copy.mapControls} unsupportedLabel={copy.mapUnsupported} />
      </section>
    </div>
  );
}
