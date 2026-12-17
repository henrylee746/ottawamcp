import { createTrafficFeeds, fetchJson, gtfsDbPath } from '@ottawamcp/server';
import { connectTools, type ToolCaller } from './caller.ts';

// On globalThis because Next.js evaluates modules again after an edit in development.
declare global {
  var ottawaTools: Promise<ToolCaller> | undefined;
}

export function sharedTools(): Promise<ToolCaller> {
  return (globalThis.ottawaTools ??= connectTools({ dbPath: gtfsDbPath(), traffic: createTrafficFeeds(fetchJson) }));
}
