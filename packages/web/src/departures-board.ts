import type { ToolReply } from './tools/caller.ts';

/** Tools the departures page may forward from the board. */
export const BOARD_TOOLS = ['find_stop', 'live_buses', 'next_departures'] as const;
export type BoardTool = (typeof BOARD_TOOLS)[number];

export function isBoardTool(name: string): name is BoardTool {
  return (BOARD_TOOLS as readonly string[]).includes(name);
}

/** The MCP Apps tool result the board already understands. */
export function toBoardResult(reply: ToolReply, messages?: Readonly<Record<string, string>>): { structuredContent: unknown } | { isError: true; content: [{ type: 'text'; text: string }] } {
  if (reply.ok) return { structuredContent: reply.answer };
  return { isError: true, content: [{ type: 'text', text: messages?.[reply.error.code] ?? reply.error.message }] };
}
