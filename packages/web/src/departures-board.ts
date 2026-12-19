import type { Language } from './language.ts';
import type { ToolReply } from './tools/caller.ts';

/** Tools the departures page may forward from the board. */
export const BOARD_TOOLS = ['find_stop', 'live_buses', 'next_departures'] as const;
export type BoardTool = (typeof BOARD_TOOLS)[number];

export function isBoardTool(name: string): name is BoardTool {
  return (BOARD_TOOLS as readonly string[]).includes(name);
}

/** The call the page hands the board as its `tool-input`, and runs for it. The board speaks the call's `language`. */
export function boardInput(stop: string, language: Language) {
  return { stop_code: stop, limit: 5, language };
}

/** The MCP Apps tool result the board already understands. */
export function toBoardResult(reply: ToolReply, messages?: Readonly<Record<string, string>>): { structuredContent: unknown } | { isError: true; content: [{ type: 'text'; text: string }] } {
  if (reply.ok) return { structuredContent: reply.answer };
  return { isError: true, content: [{ type: 'text', text: messages?.[reply.error.code] ?? reply.error.message }] };
}
