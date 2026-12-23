import { useEffect, useState, useSyncExternalStore } from 'react';
import { noteServerDate } from '../server-clock.ts';
import type { ToolAnswer, ToolArguments, ToolFailure, ToolName, ToolReply } from './caller.ts';

export type ToolCall = { readonly id: number; readonly tool: ToolName; readonly arguments: unknown; readonly ms: number };

const KEPT_CALLS = 30;
const NONE: readonly ToolCall[] = [];
let calls = NONE;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The latest tool calls this page made, newest first. */
export function useToolCalls(): readonly ToolCall[] {
  return useSyncExternalStore(subscribe, () => calls, () => NONE);
}

export async function postTool(tool: string, input: unknown, signal: AbortSignal): Promise<Response> {
  const response = await fetch('/api/tools', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ tool, arguments: input }), signal });
  noteServerDate(response.headers.get('date'));
  return response;
}

async function callTool<T extends ToolName>(tool: T, input: ToolArguments<T>, signal: AbortSignal): Promise<ToolReply<T>> {
  let reply: ToolReply<T>;
  try {
    reply = await (await postTool(tool, input, signal)).json();
  } catch (error) {
    reply = { ok: false, error: { code: 'NETWORK', message: String(error) }, ms: 0 };
  }
  if (!signal.aborted) {
    calls = [{ id: (calls[0]?.id ?? 0) + 1, tool, arguments: input, ms: reply.ms }, ...calls].slice(0, KEPT_CALLS);
    for (const listener of listeners) listener();
  }
  return reply;
}

export type ToolState<T extends ToolName> =
  | { readonly status: 'idle' | 'loading' }
  /** `stale` when a later refresh failed. */
  | { readonly status: 'ready'; readonly answer: ToolAnswer<T>; readonly stale: boolean }
  | { readonly status: 'failed'; readonly error: ToolFailure; readonly retry: () => void };

type Settled<T extends ToolName> = { readonly key: string; readonly reply: ToolReply<T>; readonly stale: boolean };

/**
 * The answer of `tool` for `input`, or idle while `input` is null, which forgets the answer. An answer for an
 * earlier input is never shown. Changing `refresh` asks again and keeps the current answer until the new one arrives.
 */
export function useTool<T extends ToolName>(tool: T, input: ToolArguments<T> | null, refresh = 0): ToolState<T> {
  const key = input && JSON.stringify(input);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Asking again after a pause must not show what was true before it.
  if (key === null && settled !== null) setSettled(null);

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    void callTool(tool, JSON.parse(key), controller.signal).then((reply) => {
      if (controller.signal.aborted) return;
      setSettled((last) => (!reply.ok && last?.key === key && last.reply.ok ? { ...last, stale: true } : { key, reply, stale: false }));
    });
    return () => controller.abort();
  }, [tool, key, refresh, attempt]);

  if (key === null) return { status: 'idle' };
  if (settled?.key !== key) return { status: 'loading' };
  if (settled.reply.ok) return { status: 'ready', answer: settled.reply.answer, stale: settled.stale };
  const retry = () => {
    setSettled(null);
    setAttempt(attempt + 1);
  };
  return { status: 'failed', error: settled.reply.error, retry };
}

/** `useTool` for an input that changes often: its last answer stays, as `stale`, until the one for the new input arrives. A null input clears it. */
export function useToolKeepingLast<T extends ToolName>(tool: T, input: ToolArguments<T> | null, refresh = 0): ToolState<T> {
  const state = useTool(tool, input, refresh);
  const [last, setLast] = useState<ToolAnswer<T> | null>(null);
  const kept = state.status === 'ready' ? state.answer : state.status === 'idle' ? null : last;
  if (kept !== last) setLast(() => kept);
  return state.status === 'ready' || kept === null ? state : { status: 'ready', answer: kept, stale: true };
}
