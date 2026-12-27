import {
  createMcpHandler,
  createScheduleStore,
  createServerFactory,
  createServiceAlertFeed,
  createTrafficFeeds,
  createUsageMeter,
  dailyReliabilityCsv,
  type FeedStatus,
  fetchJson,
  gtfsDbPath,
  ottawaLiveFeeds,
  type RefreshEvent,
  readFeedStatus,
  type ReliabilityGridResult,
  reliabilityGrid,
  type reliabilityGridInput,
  reliabilityRoutes,
  type reliabilityRoutesOutput,
  startGtfsRefresh,
  startReliability,
  streetsDbPath,
  watchBuses,
} from '@ottawamcp/server';
import type { ParkAndCycleLot } from '@ottawamcp/server/park-and-cycle';
import type * as z from 'zod/v4';
import { connectTools, type ToolCaller, type ToolFailure } from './caller.ts';
import { gridCacheKey, toolFailure } from './reliability-grid.ts';
import { createTtlCache, type TtlCache } from './ttl-cache.ts';

type McpHandler = ReturnType<typeof createMcpHandler>;
type ReliabilityRoutes = z.output<typeof reliabilityRoutesOutput>;
type GridInput = z.output<typeof reliabilityGridInput>;
type KnownStop = { readonly name: string; readonly latitude: number; readonly longitude: number };
type SharedServer = {
  readonly tools: Promise<ToolCaller>;
  unmeteredTools(): Promise<ToolCaller>;
  readonly mcp: McpHandler;
  readonly gridCache: TtlCache<ReliabilityGridResult>;
  databaseProblem(): Promise<ToolFailure | null>;
  knownStops(codes: readonly string[]): Promise<Readonly<Record<string, KnownStop>>>;
  status(): Promise<FeedStatus>;
  parkAndCycle(): Promise<readonly ParkAndCycleLot[]>;
  reliabilityRoutes(): Promise<ReliabilityRoutes>;
  reliabilityGrid(input: GridInput): Promise<ReliabilityGridResult>;
  uncachedReliabilityGrid(input: GridInput): Promise<ReliabilityGridResult>;
  dailyReliabilityCsv(date: number): string | null;
  stop(): void;
};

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
  } else if (event.kind === 'waiting') {
    console.error(`ottawamcp kept its timetable: the new ${event.agency} feed has no service on ${event.date}, which is still running.`);
  } else if (event.kind === 'error') {
    console.error('ottawamcp timetable refresh failed:', event.error);
  }
}

export function shared(): SharedServer {
  return (globalThis.ottawaServer ??= startServer());
}

function startServer(): SharedServer {
  const dbPath = gtfsDbPath();
  const refresh = process.env['OTTAWA_GTFS_AUTO_REFRESH'] === '0' ? null : startGtfsRefresh({ dbPath, onEvent: logRefresh });
  const traffic = createTrafficFeeds(fetchJson);
  const { all: live, ocTranspo, sto } = ottawaLiveFeeds();
  const alerts = createServiceAlertFeed();
  const usage = createUsageMeter();
  const reliability = startReliability({ dbPath, trips: [ocTranspo.trips, sto.trips], enabledByDefault: true });
  const watcher = watchBuses([ocTranspo, sto]);
  const store = createScheduleStore(dbPath);
  const history = reliability.history;
  const createServer = createServerFactory({ dbPath, streetsPath: streetsDbPath(), traffic, live, alerts, usage, reliability: history });
  const tools = connectTools(createServer);
  const gridCache = createTtlCache<ReliabilityGridResult>();
  const routesCache = createTtlCache<ReliabilityRoutes>(1);
  const uncachedReliabilityGrid = (input: GridInput) =>
    store.withSchedule((schedule) => reliabilityGrid({ schedule, history, now: Temporal.Now.instant() }, input));
  return {
    tools,
    unmeteredTools: () => connectTools(() => createServer.unmetered()),
    mcp: createMcpHandler(createServer),
    gridCache,
    async databaseProblem() {
      try {
        const present = await store.withSchedule((schedule) => schedule !== null);
        if (present) return null;
      } catch (error) {
        return toolFailure(error);
      }
      const probe = await (await tools)({ tool: 'find_stop', arguments: { query: '3000', limit: 1 } });
      return probe.ok ? null : probe.error;
    },
    async knownStops(codes) {
      const wanted = new Set(codes);
      if (wanted.size === 0) return {};
      try {
        return await store.withSchedule((schedule) => {
          if (!schedule) return {};
          const found: Record<string, KnownStop> = {};
          for (const stop of schedule.stops) {
            if (!wanted.has(stop.code) || found[stop.code]) continue;
            found[stop.code] = { name: stop.name, latitude: stop.location.lat, longitude: stop.location.lon };
            if (Object.keys(found).length === wanted.size) break;
          }
          return found;
        });
      } catch {
        return {};
      }
    },
    status: () => readFeedStatus({ dbPath, live, liveAgencies: { ocTranspo, sto }, alerts, traffic, now: Temporal.Now.instant(), usage, reliability: reliability.health() }),
    parkAndCycle: traffic.parkAndCycle,
    reliabilityRoutes: async () => {
      const now = Date.now();
      const cached = routesCache.get('routes', now);
      if (cached !== undefined) return cached;
      const result = await store.withSchedule((schedule) => reliabilityRoutes({ schedule, history, now: Temporal.Now.instant() }));
      if (!result.problem) routesCache.set('routes', result, now);
      return result;
    },
    uncachedReliabilityGrid,
    reliabilityGrid: async (input) => {
      const key = gridCacheKey(input);
      const now = Date.now();
      const cached = gridCache.get(key, now);
      if (cached !== undefined) return cached;
      const result = await uncachedReliabilityGrid(input);
      if (!result.problem) gridCache.set(key, result, now);
      return result;
    },
    dailyReliabilityCsv: (date) => dailyReliabilityCsv(history, date),
    stop() {
      refresh?.stop();
      reliability.stop();
      watcher.stop();
      store.close();
    },
  };
}
