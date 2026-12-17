#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { gtfsDbPath } from './schedule/db-path.ts';
import { createServer } from './server.ts';
import { createTrafficFeeds, fetchJson } from './traffic/feeds.ts';

const dbPath = gtfsDbPath();
const traffic = createTrafficFeeds(fetchJson);
serveStdio(() => createServer({ dbPath, traffic }));
console.error(
  existsSync(dbPath)
    ? `ottawamcp on stdio, schedule database ${dbPath}`
    : `ottawamcp on stdio. No schedule database at ${dbPath}: transit tools will ask you to run \`pnpm build:gtfs\`.`,
);
