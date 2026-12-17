import { createLiveFeed, createTrafficFeeds, fetchJson, gtfsDbPath, ocTranspoApiKey, type RefreshEvent, startGtfsRefresh, streetsDbPath } from '@ottawamcp/server';
import { connectTools, type ToolCaller } from './caller.ts';

// On globalThis because Next.js evaluates modules again after an edit in development.
declare global {
  var ottawaTools: Promise<ToolCaller> | undefined;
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
  if (!globalThis.ottawaTools) {
    const dbPath = gtfsDbPath();
    if (process.env['OTTAWA_GTFS_AUTO_REFRESH'] !== '0') {
      startGtfsRefresh({ dbPath, onEvent: logRefresh });
    }
    globalThis.ottawaTools = connectTools({
      dbPath,
      streetsPath: streetsDbPath(),
      traffic: createTrafficFeeds(fetchJson),
      live: createLiveFeed(ocTranspoApiKey()),
    });
  }
  return globalThis.ottawaTools;
}
