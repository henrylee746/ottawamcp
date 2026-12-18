'use client';

import { useEffect, useRef } from 'react';
import type { Language } from '../language.ts';
import { isBoardTool, toBoardResult } from '../departures-board.ts';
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

/** Hosts the departures-board HTML and forwards its tool calls to this site. */
export function StopBoard({ language, stop }: { language: Language; stop: string }) {
  const iframe = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const frame = iframe.current;
    if (!frame) return;

    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow) return;
      const message = event.data as { jsonrpc?: string; id?: number; method?: string; params?: { name?: string; arguments?: unknown } };
      if (!message || message.jsonrpc !== '2.0' || !frame.contentWindow) return;
      if (message.method === 'ui/initialize') {
        const input = { stop_code: stop, limit: 5, language };
        frame.contentWindow.postMessage(
          { jsonrpc: '2.0', id: message.id, result: { protocolVersion: '2026-01-26', hostCapabilities: { serverTools: {} }, hostContext: { theme: 'light' } } },
          '*',
        );
        frame.contentWindow.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-input', params: { arguments: input } }, '*');
        void callBoardTool('next_departures', input).then((result) => {
          frame.contentWindow?.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: result }, '*');
        });
        return;
      }
      if (message.method === 'tools/call' && typeof message.id === 'number') {
        void callBoardTool(message.params?.name ?? '', message.params?.arguments).then((result) => {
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

  return <iframe ref={iframe} title="Departures" />;
}
