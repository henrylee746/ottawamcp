#!/usr/bin/env node
// Node before 26 has no global Temporal. This adds it, and leaves a native one alone.
import 'temporal-polyfill/global';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { ottawaLiveFeeds } from './live/sources.ts';
import { createServiceAlertFeed } from './live/service-alerts.ts';
import { gtfsDbPath } from './schedule/db-path.ts';
import { startReliability } from './reliability/recorder.ts';
import { reliabilityRemoteUrl } from './reliability/remote.ts';
import { type RefreshEvent, refreshGtfs, startGtfsRefresh } from './schedule/refresh.ts';
import { createServerFactory } from './server.ts';
import { streetsDbPath } from './streets/streets-file.ts';
import { createTrafficFeeds, fetchJson } from './traffic/feeds.ts';

function logRefresh(event: RefreshEvent): void {
  if (event.kind === 'updated') {
    const { feedStart, feedEnd, timezone, trips } = event.summary;
    console.error(`ottawamcp refreshed timetable: feed ${feedStart}-${feedEnd} (${timezone}), ${trips} trips.`);
  } else if (event.kind === 'waiting') {
    console.error(`ottawamcp kept its timetable: the new ${event.agency} feed has no service on ${event.date}, which is still running.`);
  } else if (event.kind === 'error') {
    console.error('ottawamcp timetable refresh failed:', event.error);
  }
}

const dbPath = gtfsDbPath();
const traffic = createTrafficFeeds(fetchJson);
const { all: live, ocTranspo, sto } = ottawaLiveFeeds();
let downloading = false;
if (process.env['OTTAWA_GTFS_AUTO_REFRESH'] !== '0') {
  // The refresh below only keeps a timetable up to date. With none yet, as on a first run from npx, download it now.
  if (!existsSync(dbPath)) {
    downloading = true;
    console.error(`ottawamcp is downloading the timetable to ${dbPath}. Transit tools are ready in a minute.`);
    mkdirSync(dirname(dbPath), { recursive: true });
    refreshGtfs({ dbPath }).then(
      (result) => result.status === 'updated' && logRefresh({ kind: 'updated', summary: result.summary }),
      (error: unknown) => logRefresh({ kind: 'error', error }),
    );
  }
  startGtfsRefresh({ dbPath, onEvent: logRefresh });
}
// On a laptop the server lives only while a client is open, so it records delays only when OTTAWA_RELIABILITY=1.
const { history } = startReliability({ dbPath, trips: [ocTranspo.trips, sto.trips], enabledByDefault: false });
serveStdio(createServerFactory({ dbPath, streetsPath: streetsDbPath(), traffic, live, alerts: createServiceAlertFeed(), reliability: history, reliabilityRemote: reliabilityRemoteUrl() }));
console.error(
  existsSync(dbPath) || downloading
    ? `ottawamcp on stdio, schedule database ${dbPath}`
    : `ottawamcp on stdio. No schedule database at ${dbPath}: transit tools will ask you to run \`bun run build:gtfs\`.`,
);
