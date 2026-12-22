// Node before 26 has no global Temporal. This adds it, and leaves a native one alone.
import 'temporal-polyfill/global';
// Serves the tools over HTTP. Re-exported so the web app uses this package's copy of the SDK.
export { createMcpHandler } from '@modelcontextprotocol/server';
export { parseToolErrorText, type ToolErrorCode } from './errors.ts';
export { estimateFare, type FareEstimate, FareEstimateSchema, type FareRide } from './fares.ts';
export { ocTranspoApiKey, stoApiKeys } from './live/api-key.ts';
export { createLiveFeed, mergeLiveFeeds } from './live/live-feed.ts';
export { ottawaLiveFeed, ottawaLiveFeeds } from './live/sources.ts';
export { createStoLiveFeed, stoRequestUrl } from './live/sto-feed.ts';
export { type BusNotice } from './live/bus-notice.ts';
export { watchBuses } from './live/still-buses.ts';
export { type ScheduledTrain, scheduledTrains } from './live/scheduled-trains.ts';
export { createServiceAlertFeed } from './live/service-alerts.ts';
export { createLocalPlaceSearch, type GeocodedPlace, type PlaceSearch } from './places/place-index.ts';
export { type Exclusion, ExclusionSchema } from './planner/exclusions.ts';
export { gtfsDbPath } from './schedule/db-path.ts';
export {
  type FeedUrl,
  GTFS_FEEDS,
  type RefreshEvent,
  type RefreshHandle,
  type RefreshOptions,
  type RefreshResult,
  type RefreshSchedulerOptions,
  refreshGtfs,
  startGtfsRefresh,
} from './schedule/refresh.ts';
export { createServerFactory, type ServerFactory, type ServerOptions } from './server.ts';
export { type FeedStatus, feedStatusSchema, readFeedStatus } from './status.ts';
export { type Reliability, startReliability } from './reliability/recorder.ts';
export {
  dailyReliabilityCsv,
  type DailyReliabilityRow,
  dailyReliabilityRows,
  exportFileName,
  formatGtfsDate,
  parseIsoDate,
  yesterdayIn,
} from './reliability/export.ts';
export { createUsageMeter, type ToolUsage, type Usage, type UsageMeter } from './usage.ts';
export { streetsDbPath } from './streets/streets-file.ts';
export { commuteAdviceInput, commuteAdviceMeta, commuteAdviceOutput } from './tools/commute-advice.ts';
export { findPlaceInput, findPlaceOutput } from './tools/find-place.ts';
export { findRouteInput, findRouteOutput } from './tools/find-route.ts';
export { findStopInput, findStopOutput } from './tools/find-stop.ts';
export { liveBusesInput, liveBusesMeta, liveBusesOutput } from './tools/live-buses.ts';
export { NEXT_DEPARTURES_APP_URI, nextDeparturesAppHtml } from './tools/next-departures-app.ts';
export { nextDeparturesInput, nextDeparturesOutput } from './tools/next-departures.ts';
export { parkAndRideInput, parkAndRideOutput } from './tools/park-and-ride.ts';
export { type ReliabilityHistory } from './reliability/history.ts';
export { createScheduleStore, type ScheduleStore } from './schedule/store.ts';
export {
  reliabilityCellOutput,
  type ReliabilityCellResult,
  reliabilityGrid,
  reliabilityGridInput,
  reliabilityGridOutput,
  type ReliabilityGridResult,
  reliabilityInput,
  reliabilityOutput,
  type ReliabilityRoute,
  reliabilityRoutes,
  reliabilityRoutesOutput,
  reliabilityRouteSchema,
} from './tools/reliability.ts';
export { roadEventsInput, roadEventsOutput } from './tools/road-events.ts';
export { routeScheduleInput, routeScheduleMeta, routeScheduleOutput } from './tools/route-schedule.ts';
export { serviceStatusInput, serviceStatusOutput } from './tools/service-status.ts';
export { stopScheduleInput, stopScheduleOutput } from './tools/stop-schedule.ts';
export { createTrafficFeeds, fetchJson } from './traffic/feeds.ts';
