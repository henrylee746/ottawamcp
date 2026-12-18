import { createLiveFeed, createMcpHandler, createServerFactory, createServiceAlertFeed, createTrafficFeeds, fetchJson, gtfsDbPath, ocTranspoApiKey, type RefreshEvent, startGtfsRefresh, streetsDbPath } from '@ottawamcp/server';
import { connectTools, type ToolCaller } from './caller.ts';

type McpHandler = ReturnType<typeof createMcpHandler>;
type SharedServer = { readonly tools: Promise<ToolCaller>; readonly mcp: McpHandler; stop(): void };

// On globalThis because Next.js loads this module separately for the page and for the tool route.
declare global {
  var ottawaServer: SharedServer | undefined;
}

// In development Next.js runs this module again after an edit to the server, whose old copy would not have the edit.
if (process.env.NODE_ENV === 'development') {
  globalThis.ottawaServer?.stop();
  globalThis.ottawaServer = undefined;
}

function logRefresh(event: RefreshEvent): void {
  if (event.kind === 'updated') {
    const { feedStart, feedEnd, timezone, trips } = event.summary;
    console.error(`ottawamcp refreshed timetable: feed ${feedStart}-${feedEnd} (${timezone}), ${trips} trips.`);
  } else if (event.kind === 'error') {
    console.error('ottawamcp timetable refresh failed:', event.error);
  }
}

export function sharedTools(): Promise<ToolCaller> {
  return (globalThis.ottawaServer ??= startServer()).tools;
}

/** The same tools for MCP clients over HTTP. */
export function sharedMcp(): McpHandler {
  return (globalThis.ottawaServer ??= startServer()).mcp;
}

function startServer(): SharedServer {
  const dbPath = gtfsDbPath();
  const refresh = process.env['OTTAWA_GTFS_AUTO_REFRESH'] === '0' ? null : startGtfsRefresh({ dbPath, onEvent: logRefresh });
  const createServer = createServerFactory({
    dbPath,
    streetsPath: streetsDbPath(),
    traffic: createTrafficFeeds(fetchJson),
    live: createLiveFeed(ocTranspoApiKey()),
    alerts: createServiceAlertFeed(),
  });
  return { tools: connectTools(createServer), mcp: createMcpHandler(createServer), stop: () => refresh?.stop() };
}
