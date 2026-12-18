'use client';

import { useEffect, useRef, useState } from 'react';
import { BoardMap, type BoardBus, type BoardPlace } from './board-map.tsx';
import { isBoardTool, toBoardResult } from '../departures-board.ts';
import type { Language } from '../language.ts';
import { COPY } from '../copy.ts';
import type { ToolReply } from '../tools/caller.ts';

async function callBoardTool(name: string, args: unknown): Promise<ReturnType<typeof toBoardResult>> {
  if (!isBoardTool(name) || args === null || typeof args !== 'object' || Array.isArray(args)) {
    return { isError: true, content: [{ type: 'text', text: 'That tool is not available on this page.' }] };
  }
  const response = await fetch('/api/tools', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ tool: name, arguments: args }),
  });
  const reply = (await response.json()) as ToolReply;
  return toBoardResult(reply);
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
  const [place, setPlace] = useState<BoardPlace | null>(null);
  const [buses, setBuses] = useState<readonly BoardBus[]>([]);
  const copy = COPY[language];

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
        if (typeof height === 'number' && height > 0) frame.style.height = `${Math.ceil(height)}px`;
        return;
      }
      if (message.method === 'ui/initialize') {
        const input = { stop_code: stop, limit: 5, language };
        frame.contentWindow.postMessage(
          { jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2026-01-26', hostCapabilities: { serverTools: {} }, hostContext: { theme: 'light' } } },
          '*',
        );
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ottawamcp/host-map' }, '*');
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: input } }, '*');
        void callBoardTool('next_departures', input).then((result) => {
          frame.contentWindow?.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: result }, '*');
        });
        return;
      }
      if (message.method === 'tools/call' && typeof message.id === 'number') {
        const name = message.params?.name ?? '';
        void callBoardTool(name, message.params?.arguments).then((result) => {
          record(name, result, stop, setPlace, setBuses);
          frame.contentWindow?.postMessage({ jsonrpc: '2.0', id: message.id, result }, '*');
        });
      }
    };

    window.addEventListener('message', onMessage);
    frame.src = '/api/departures-board';
    return () => {
      window.removeEventListener('message', onMessage);
      frame.src = 'about:blank';
    };
  }, [language, stop]);

  return (
    <div className="board-stage">
      <iframe ref={iframe} title="Departures" />
      <BoardMap place={place} buses={buses} label={copy.whereBuses} />
    </div>
  );
}
