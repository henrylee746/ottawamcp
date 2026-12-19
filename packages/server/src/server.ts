import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/server';
import { ToolError, toolErrorText } from './errors.ts';
import { createLocalPlaceSearch, type PlaceSearch } from './places/place-index.ts';
import { createLiveFeed, type LiveFeed } from './live/live-feed.ts';
import { NO_SERVICE_ALERTS, type ServiceAlertFeed } from './live/service-alerts.ts';
import { openSchedule, type Schedule } from './schedule/schedule.ts';
import { createScheduleStore } from './schedule/store.ts';
import { openStreets } from './streets/streets-file.ts';
import type { Streets } from './streets/streets.ts';
import type { TrafficFeeds } from './traffic/feeds.ts';
import type { ReliabilityHistory } from './reliability/history.ts';
import { meterTools, type UsageMeter } from './usage.ts';
import {
  commuteAdvice,
  commuteAdviceDescription,
  commuteAdviceInput,
  commuteAdviceReply,
  commuteAdviceText,
} from './tools/commute-advice.ts';
import { findPlace, findPlaceDescription, findPlaceInput, findPlaceOutput, findPlaceText } from './tools/find-place.ts';
import { findRoute, findRouteDescription, findRouteInput, findRouteOutput, findRouteText } from './tools/find-route.ts';
import { findStop, findStopDescription, findStopInput, findStopOutput, findStopText } from './tools/find-stop.ts';
import { liveBuses, liveBusesDescription, liveBusesInput, liveBusesOutput, liveBusesText } from './tools/live-buses.ts';
import {
  nextDepartures,
  nextDeparturesDescription,
  nextDeparturesInput,
  nextDeparturesOutput,
  nextDeparturesText,
} from './tools/next-departures.ts';
import { NEXT_DEPARTURES_APP_URI, nextDeparturesAppHtml } from './tools/next-departures-app.ts';
import { parkAndRide, parkAndRideDescription, parkAndRideInput, parkAndRideOutput, parkAndRideText } from './tools/park-and-ride.ts';
import { reliabilityAnswer, reliabilityDescription, reliabilityInput, reliabilityOutput, reliabilityText } from './tools/reliability.ts';
import { roadEvents, roadEventsDescription, roadEventsInput, roadEventsOutput, roadEventsText } from './tools/road-events.ts';
import {
  serviceStatus,
  serviceStatusDescription,
  serviceStatusInput,
  serviceStatusOutput,
  serviceStatusText,
} from './tools/service-status.ts';

export type ServerOptions = {
  readonly dbPath: string;
  /** The file built by `bun run build:streets`. Without it, walks are estimated and find_place cannot answer. */
  readonly streetsPath?: string | undefined;
  readonly traffic: TrafficFeeds;
  /** OC Transpo's live predictions and bus positions. All times are the timetable's without it. */
  readonly live?: LiveFeed | undefined;
  /** OC Transpo's detour and disruption notices. Answers say they were not checked without it. */
  readonly alerts?: ServiceAlertFeed | undefined;
  readonly places?: PlaceSearch | undefined;
  /** The delays recorded from the live feed, for `reliability`. Without it that tool says nothing was recorded. */
  readonly reliability?: ReliabilityHistory | undefined;
  /** When this server has no history, read the hosted one at this base URL. */
  readonly reliabilityRemote?: string | null | undefined;
  /** Counts every tool call by name. Share one with `readFeedStatus` to report the counts. */
  readonly usage?: UsageMeter | undefined;
};

/** Wraps a tool result as compact text plus structured content. */
function reply<T extends Record<string, unknown>>(result: T, text: (result: T) => string) {
  return { content: [{ type: 'text' as const, text: text(result) }], structuredContent: result };
}

/** Known tool errors become `isError` results. */
async function answer<T>(run: () => T | Promise<T>, language: 'en' | 'fr' = 'en') {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof ToolError)) throw error;
    return { isError: true as const, content: [{ type: 'text' as const, text: toolErrorText(error, language) }] };
  }
}

/** Makes a fresh MCP server on each call. */
export type ServerFactory = () => McpServer;

/** Makes an MCP server per connection or request. All of them share one open timetable and streets file. */
export function createServerFactory({
  dbPath,
  streetsPath,
  traffic,
  live = createLiveFeed(undefined),
  alerts = NO_SERVICE_ALERTS,
  places = createLocalPlaceSearch(streetsPath),
  reliability: history,
  reliabilityRemote,
  usage,
}: ServerOptions): ServerFactory {
  let streets: Streets | null = null;
  const readStreets = () => (streets ??= streetsPath === undefined ? null : openStreets(streetsPath));
  const store = createScheduleStore(dbPath, (path) => openSchedule(path, readStreets));
  // The City tools need the timetable only to look up a stop code, so a point search survives a missing or old database.
  const withScheduleFor = <T>(input: { stop_code?: string | undefined }, run: (schedule: Schedule | null) => Promise<T>) =>
    input.stop_code === undefined ? run(null) : store.withSchedule(run);

  return () => {
    const server = new McpServer({ name: 'ottawamcp', version: '0.6.1' }); // x-release-please-version
    if (usage) meterTools(server, usage);
    server.registerTool(
      'find_place',
      {
        title: 'Find Ottawa address or place',
        description: findPlaceDescription,
        inputSchema: findPlaceInput,
        outputSchema: findPlaceOutput,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (input) => answer(async () => reply(await findPlace({ places }, input), findPlaceText)),
    );
    server.registerTool(
      'find_stop',
      {
        title: 'Find OC Transpo stop',
        description: findStopDescription,
        inputSchema: findStopInput,
        outputSchema: findStopOutput,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (input) => answer(() => store.withSchedule((schedule) => reply(findStop({ schedule }, input), findStopText))),
    );
    server.registerTool(
      'find_route',
      {
        title: 'Find OC Transpo or STO route',
        description: findRouteDescription,
        inputSchema: findRouteInput,
        outputSchema: findRouteOutput,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (input) => answer(() => store.withSchedule((schedule) => reply(findRoute({ schedule }, input), findRouteText))),
    );
    registerAppTool(
      server,
      'next_departures',
      {
        title: 'Next departures',
        description: nextDeparturesDescription,
        inputSchema: nextDeparturesInput,
        outputSchema: nextDeparturesOutput,
        annotations: { readOnlyHint: true, openWorldHint: true },
        _meta: { ui: { resourceUri: NEXT_DEPARTURES_APP_URI } },
      },
      (input) =>
        answer(
          () =>
            store.withSchedule(async (schedule) => {
              const [trips, buses, serviceAlerts] = await Promise.all([live.trips(), live.buses(), alerts.alerts(input.language)]);
              return reply(
                nextDepartures({ schedule, live: trips, buses, alerts: serviceAlerts, now: Temporal.Now.instant() }, input),
                (result) => nextDeparturesText(result, input.language),
              );
            }),
          input.language,
        ),
    );
    registerAppResource(
      server,
      'Departures board',
      NEXT_DEPARTURES_APP_URI,
      { description: 'Shows the departures, can refresh them, and draws the stop and its buses when the client lets the page call tools.' },
      () => ({
        contents: [
          { uri: NEXT_DEPARTURES_APP_URI, mimeType: RESOURCE_MIME_TYPE, text: nextDeparturesAppHtml, _meta: { ui: { prefersBorder: true } } },
        ],
      }),
    );
    server.registerTool(
      'live_buses',
      {
        title: 'Live bus positions',
        description: liveBusesDescription,
        inputSchema: liveBusesInput,
        outputSchema: liveBusesOutput,
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      (input) =>
        answer(() =>
          store.withSchedule(async (schedule) => {
            const [buses, trips] = await Promise.all([live.buses(), live.trips()]);
            const extras = trips.status === 'checked' ? trips.feed.extras : [];
            return reply(liveBuses({ schedule, live: buses, extras }, input), liveBusesText);
          }),
        ),
    );
    server.registerTool(
      'road_events',
      {
        title: 'Ottawa road events',
        description: roadEventsDescription,
        inputSchema: roadEventsInput,
        outputSchema: roadEventsOutput,
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      (input) =>
        answer(() =>
          withScheduleFor(input, async (schedule) =>
            reply(await roadEvents({ schedule, traffic, now: Temporal.Now.instant() }, input), roadEventsText),
          ),
        ),
    );
    server.registerTool(
      'park_and_ride',
      {
        title: 'Park & Ride lots',
        description: parkAndRideDescription,
        inputSchema: parkAndRideInput,
        outputSchema: parkAndRideOutput,
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      (input) =>
        answer(() => withScheduleFor(input, async (schedule) => reply(await parkAndRide({ schedule, traffic }, input), parkAndRideText))),
    );
    server.registerTool(
      'commute_advice',
      {
        title: 'Plan a transit trip',
        description: commuteAdviceDescription,
        inputSchema: commuteAdviceInput,
        outputSchema: commuteAdviceReply,
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      (input) =>
        answer(() =>
          store.withSchedule(async (schedule) => {
            const { result, meta } = await commuteAdvice({ schedule, live, alerts, traffic, now: Temporal.Now.instant(), reliability: history }, input);
            return { ...reply(result, commuteAdviceText), _meta: meta };
          }),
        ),
    );
    server.registerTool(
      'service_status',
      {
        title: 'OC Transpo service alerts',
        description: serviceStatusDescription,
        inputSchema: serviceStatusInput,
        outputSchema: serviceStatusOutput,
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      (input) =>
        answer(() =>
          store.withSchedule(async (schedule) => reply(serviceStatus({ schedule, alerts: await alerts.alerts(input.language) }, input), serviceStatusText)),
        ),
    );
    server.registerTool(
      'reliability',
      {
        title: 'How often a bus route runs late',
        description: reliabilityDescription,
        inputSchema: reliabilityInput,
        outputSchema: reliabilityOutput,
        annotations: { readOnlyHint: true, openWorldHint: Boolean(reliabilityRemote) },
      },
      (input) =>
        answer(() =>
          store.withSchedule(async (schedule) =>
            reply(await reliabilityAnswer({ schedule, history, now: Temporal.Now.instant(), remote: reliabilityRemote }, input), reliabilityText),
          ),
        ),
    );
    return server;
  };
}
