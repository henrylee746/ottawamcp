import {
  commuteAdviceInput,
  findPlaceInput,
  findRouteInput,
  findStopInput,
  liveBusesInput,
  nextDeparturesInput,
  parkAndRideInput,
  routeScheduleInput,
  reliabilityInput,
  roadEventsInput,
  serviceStatusInput,
  stopScheduleInput,
} from '@ottawamcp/server';
import * as z from 'zod/v4';
import { type Field, fieldsOf } from './playground.ts';
import type { ToolName } from './tools/caller.ts';

/** What a visitor can try, in the order the guide lists the tools, each with arguments that work on the real timetable. */
const PLAYGROUND: Readonly<Record<ToolName, { readonly input: z.ZodType; readonly example: Readonly<Record<string, unknown>> }>> = {
  find_place: { input: findPlaceInput, example: { query: 'Rideau Centre' } },
  find_stop: { input: findStopInput, example: { query: 'Tunney’s Pasture' } },
  find_route: { input: findRouteInput, example: { query: '7' } },
  next_departures: { input: nextDeparturesInput, example: { stop_code: '3011' } },
  stop_schedule: { input: stopScheduleInput, example: { stop_code: '3009' } },
  route_schedule: { input: routeScheduleInput, example: { route: '7' } },
  commute_advice: { input: commuteAdviceInput, example: { from: { stop_code: '3011' }, to: { stop_code: '3009' } } },
  live_buses: { input: liveBusesInput, example: { route: '95' } },
  service_status: { input: serviceStatusInput, example: { route: '1' } },
  reliability: { input: reliabilityInput, example: { route: '7', stop_code: '3009', hour: 8, day_type: 'weekday' } },
  road_events: { input: roadEventsInput, example: { stop_code: '3011' } },
  park_and_ride: { input: parkAndRideInput, example: { stop_code: '3011' } },
};

export type PlaygroundTool = { readonly name: ToolName; readonly fields: readonly Field[]; readonly example: Readonly<Record<string, unknown>> };

export function playgroundTools(): PlaygroundTool[] {
  return (Object.entries(PLAYGROUND) as [ToolName, (typeof PLAYGROUND)[ToolName]][]).map(([name, { input, example }]) => ({
    name,
    fields: fieldsOf(z.toJSONSchema(input, { io: 'input' }) as Parameters<typeof fieldsOf>[0]),
    example,
  }));
}
