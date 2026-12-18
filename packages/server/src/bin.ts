#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { ocTranspoApiKey } from './live/api-key.ts';
import { createLiveFeed } from './live/live-feed.ts';
import { createServiceAlertFeed } from './live/service-alerts.ts';
import { gtfsDbPath } from './schedule/db-path.ts';
import { type RefreshEvent, startGtfsRefresh } from './schedule/refresh.ts';
import { createServerFactory } from './server.ts';
import { streetsDbPath } from './streets/streets-file.ts';
import { createTrafficFeeds, fetchJson } from './traffic/feeds.ts';

function logRefresh(event: RefreshEvent): void {
  if (event.kind === 'updated') {
    const { feedStart, feedEnd, timezone, trips } = event.summary;
    console.error(`ottawamcp refreshed timetable: feed ${feedStart}-${feedEnd} (${timezone}), ${trips} trips.`);
  } else if (event.kind === 'error') {
    console.error('ottawamcp timetable refresh failed:', event.error);
  }
}

const dbPath = gtfsDbPath();
const traffic = createTrafficFeeds(fetchJson);
const live = createLiveFeed(ocTranspoApiKey());
if (process.env['OTTAWA_GTFS_AUTO_REFRESH'] !== '0') {
  startGtfsRefresh({ dbPath, onEvent: logRefresh });
}
serveStdio(createServerFactory({ dbPath, streetsPath: streetsDbPath(), traffic, live, alerts: createServiceAlertFeed() }));
console.error(
  existsSync(dbPath)
    ? `ottawamcp on stdio, schedule database ${dbPath}`
    : `ottawamcp on stdio. No schedule database at ${dbPath}: transit tools will ask you to run \`bun run build:gtfs\`.`,
);
