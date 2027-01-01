import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { McpServer } from '@modelcontextprotocol/server';
import type * as z from 'zod/v4';
import { ToolError, toolErrorText } from './errors.ts';
import { createLocalPlaceSearch, type PlaceSearch } from './places/place-index.ts';
import { createLiveFeed, type LiveFeed } from './live/live-feed.ts';
import { NO_SERVICE_ALERTS, type ServiceAlertFeed } from './live/service-alerts.ts';
import { openSchedule, type Schedule } from './schedule/schedule.ts';
import { createScheduleStore } from './schedule/store.ts';
import { openBikeStreets, openStreets } from './streets/streets-file.ts';
import type { Streets } from './streets/streets.ts';
import type { TrafficFeeds } from './traffic/feeds.ts';
import type { ReliabilityHistory } from './reliability/history.ts';
import { meterTools, type UsageMeter } from './usage.ts';
import { commuteAdvice, commuteAdviceDescription, commuteAdviceInput, commuteAdviceReply, commuteAdviceText } from './tools/commute-advice.ts';
import { findPlace, findPlaceDescription, findPlaceInput, findPlaceOutput, findPlaceText } from './tools/find-place.ts';
import { findRoute, findRouteDescription, findRouteInput, findRouteOutput, findRouteText } from './tools/find-route.ts';
import { findStop, findStopDescription, findStopInput, findStopOutput, findStopText } from './tools/find-stop.ts';
import { liveBuses, liveBusesDescription, liveBusesInput, liveBusesOutput, liveBusesText, liveBusMeta } from './tools/live-buses.ts';
import { nextDepartures, nextDeparturesDescription, nextDeparturesInput, nextDeparturesOutput, nextDeparturesText } from './tools/next-departures.ts';
import { NEXT_DEPARTURES_APP_URI, nextDeparturesAppHtml } from './tools/next-departures-app.ts';
import { parkAndRide, parkAndRideDescription, parkAndRideInput, parkAndRideOutput, parkAndRideText } from './tools/park-and-ride.ts';
import { reliabilityAnswer, reliabilityDescription, reliabilityInput, reliabilityOutput, reliabilityText } from './tools/reliability.ts';
import { roadEvents, roadEventsDescription, roadEventsInput, roadEventsOutput, roadEventsText } from './tools/road-events.ts';
import { routeSchedule, routeScheduleDescription, routeScheduleInput, routeScheduleOutput, routeScheduleText } from './tools/route-schedule.ts';
import { serviceStatus, serviceStatusDescription, serviceStatusInput, serviceStatusOutput, serviceStatusText } from './tools/service-status.ts';
import { stopSchedule, stopScheduleDescription, stopScheduleInput, stopScheduleOutput, stopScheduleText } from './tools/stop-schedule.ts';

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

/** The `language` a tool's input asks for, for tools that take one. */
function languageOf(input: unknown): 'en' | 'fr' {
  return typeof input === 'object' && input !== null && 'language' in input && input.language === 'fr' ? 'fr' : 'en';
}

/** Makes a fresh MCP server on each call. */
export type ServerFactory = (() => McpServer) & {
  /** A server whose calls are left out of `usage`, for calls nobody asked for. */
  unmetered(): McpServer;
};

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
  let streets: Streets | null | undefined;
  let bikeStreets: Streets | null | undefined;
  const readStreets = () => (streets ??= streetsPath === undefined ? null : openStreets(streetsPath));
  const readBikeStreets = () => (bikeStreets ??= streetsPath === undefined ? null : openBikeStreets(streetsPath));
  const store = createScheduleStore(dbPath, (path) => openSchedule(path, readStreets, readBikeStreets));
  // The City tools need the timetable only to look up a stop code, so a point search survives a missing or old database.
  const withScheduleFor = <T>(input: { stop_code?: string | undefined }, run: (schedule: Schedule | null) => Promise<T>) =>
    input.stop_code === undefined ? run(null) : store.withSchedule(run);

  const build = (metered: boolean) => {
    const server = new McpServer({ name: 'ottawamcp', version: '0.11.2' }); // x-release-please-version
    if (usage && metered) meterTools(server, usage);

    const register = <I extends z.ZodType, O extends z.ZodType, R extends Record<string, unknown>>(
      name: string,
      config: { title: string; description: string; inputSchema: I; outputSchema: O; openWorldHint: boolean },
      run: (input: z.output<I>) => R | Promise<R>,
      text: (result: R, input: z.output<I>) => string,
    ) => {
      (server.registerTool as (name: string, cfg: Record<string, unknown>, cb: (input: z.output<I>) => unknown) => void)(
        name,
        {
          title: config.title,
          description: config.description,
          inputSchema: config.inputSchema,
          outputSchema: config.outputSchema,
          annotations: { readOnlyHint: true, openWorldHint: config.openWorldHint },
        },
        (input) => answer(async () => reply(await run(input), (result) => text(result, input)), languageOf(input)),
      );
    };

    register(
      'find_place',
      { title: 'Find Ottawa address or place', description: findPlaceDescription, inputSchema: findPlaceInput, outputSchema: findPlaceOutput, openWorldHint: false },
      (input) => findPlace({ places }, input),
      findPlaceText,
    );
    register(
      'find_stop',
      { title: 'Find OC Transpo stop', description: findStopDescription, inputSchema: findStopInput, outputSchema: findStopOutput, openWorldHint: false },
      (input) => store.withSchedule((schedule) => findStop({ schedule }, input)),
      findStopText,
    );
    register(
      'find_route',
      { title: 'Find OC Transpo or STO route', description: findRouteDescription, inputSchema: findRouteInput, outputSchema: findRouteOutput, openWorldHint: false },
      (input) => store.withSchedule((schedule) => findRoute({ schedule }, input)),
      findRouteText,
    );
    server.registerTool(
      'route_schedule',
      {
        title: 'Day timetable of a route',
        description: routeScheduleDescription,
        inputSchema: routeScheduleInput,
        outputSchema: routeScheduleOutput,
        annotations: { readOnlyHint: true, openWorldHint: false },
      },
      (input) =>
        answer(
          () =>
            store.withSchedule((schedule) => {
              const { result, meta } = routeSchedule({ schedule, now: Temporal.Now.instant() }, input);
              return { ...reply(result, (res) => routeScheduleText(res, input.language)), _meta: meta };
            }),
          input.language,
        ),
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
    register(
      'stop_schedule',
      { title: 'Day timetable at a stop', description: stopScheduleDescription, inputSchema: stopScheduleInput, outputSchema: stopScheduleOutput, openWorldHint: false },
      (input) => store.withSchedule((schedule) => stopSchedule({ schedule, now: Temporal.Now.instant() }, input)),
      (result, input) => stopScheduleText(result, input.language),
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
            const result = liveBuses({ schedule, live: buses, extras }, input);
            const meta = liveBusMeta({ schedule, live: buses, trips }, input);
            return { ...reply(result, (res) => liveBusesText(res, input.language)), _meta: meta };
          }),
          input.language,
        ),
    );
    register(
      'road_events',
      { title: 'Ottawa road events', description: roadEventsDescription, inputSchema: roadEventsInput, outputSchema: roadEventsOutput, openWorldHint: true },
      (input) => withScheduleFor(input, (schedule) => roadEvents({ schedule, traffic, now: Temporal.Now.instant() }, input)),
      roadEventsText,
    );
    register(
      'park_and_ride',
      { title: 'Park & Ride lots', description: parkAndRideDescription, inputSchema: parkAndRideInput, outputSchema: parkAndRideOutput, openWorldHint: true },
      (input) => withScheduleFor(input, (schedule) => parkAndRide({ schedule, traffic }, input)),
      parkAndRideText,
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
    register(
      'service_status',
      { title: 'OC Transpo service alerts', description: serviceStatusDescription, inputSchema: serviceStatusInput, outputSchema: serviceStatusOutput, openWorldHint: true },
      (input) => store.withSchedule(async (schedule) => serviceStatus({ schedule, alerts: await alerts.alerts(input.language) }, input)),
      (result, input) => serviceStatusText(result, input.language),
    );
    register(
      'reliability',
      {
        title: 'How often a bus route runs late',
        description: reliabilityDescription,
        inputSchema: reliabilityInput,
        outputSchema: reliabilityOutput,
        openWorldHint: Boolean(reliabilityRemote),
      },
      (input) => store.withSchedule((schedule) => reliabilityAnswer({ schedule, history, now: Temporal.Now.instant(), remote: reliabilityRemote }, input)),
      (result, input) => reliabilityText(result, input.language),
    );
    return server;
  };
  return Object.assign(() => build(true), { unmetered: () => build(false) });
}
