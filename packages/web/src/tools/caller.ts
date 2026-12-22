import { type CallToolResult, Client, InMemoryTransport } from '@modelcontextprotocol/client';
import {
  commuteAdviceInput,
  commuteAdviceMeta,
  commuteAdviceOutput,
  findPlaceInput,
  findPlaceOutput,
  findRouteInput,
  findRouteOutput,
  findStopInput,
  findStopOutput,
  liveBusesInput,
  liveBusesMeta,
  liveBusesOutput,
  nextDeparturesInput,
  nextDeparturesOutput,
  parkAndRideInput,
  parkAndRideOutput,
  parseToolErrorText,
  reliabilityInput,
  reliabilityOutput,
  roadEventsInput,
  roadEventsOutput,
  routeScheduleInput,
  routeScheduleMeta,
  routeScheduleOutput,
  serviceStatusInput,
  serviceStatusOutput,
  stopScheduleInput,
  stopScheduleOutput,
  type ServerFactory,
  type ToolErrorCode,
} from '@ottawamcp/server';
import * as z from 'zod/v4';

/** The only tools a page may call, with the input each accepts. */
export const ToolRequest = z.discriminatedUnion('tool', [
  z.object({ tool: z.literal('find_place'), arguments: findPlaceInput }),
  z.object({ tool: z.literal('find_route'), arguments: findRouteInput }),
  z.object({ tool: z.literal('find_stop'), arguments: findStopInput }),
  z.object({ tool: z.literal('next_departures'), arguments: nextDeparturesInput }),
  z.object({ tool: z.literal('stop_schedule'), arguments: stopScheduleInput }),
  z.object({ tool: z.literal('route_schedule'), arguments: routeScheduleInput }),
  z.object({ tool: z.literal('live_buses'), arguments: liveBusesInput }),
  z.object({ tool: z.literal('service_status'), arguments: serviceStatusInput }),
  z.object({ tool: z.literal('reliability'), arguments: reliabilityInput }),
  z.object({ tool: z.literal('road_events'), arguments: roadEventsInput }),
  z.object({ tool: z.literal('park_and_ride'), arguments: parkAndRideInput }),
  z.object({ tool: z.literal('commute_advice'), arguments: commuteAdviceInput }),
]);
export type ToolRequest = z.output<typeof ToolRequest>;
export type ToolName = ToolRequest['tool'];
export type ToolArguments<T extends ToolName> = Extract<z.input<typeof ToolRequest>, { tool: T }>['arguments'];

const readAnswer = {
  find_place: ({ structuredContent }: CallToolResult) => findPlaceOutput.parse(structuredContent),
  find_route: ({ structuredContent }: CallToolResult) => findRouteOutput.parse(structuredContent),
  find_stop: ({ structuredContent }: CallToolResult) => findStopOutput.parse(structuredContent),
  next_departures: ({ structuredContent }: CallToolResult) => nextDeparturesOutput.parse(structuredContent),
  stop_schedule: ({ structuredContent }: CallToolResult) => stopScheduleOutput.parse(structuredContent),
  route_schedule: ({ structuredContent, _meta }: CallToolResult) => {
    const meta = routeScheduleMeta.parse(_meta);
    return { ...routeScheduleOutput.parse(structuredContent), mapDirections: meta['ottawamcp/directions'] };
  },
  live_buses: ({ structuredContent, _meta }: CallToolResult) => {
    const meta = liveBusesMeta.parse(_meta);
    return { ...liveBusesOutput.parse(structuredContent), tracks: meta['ottawamcp/tracks'] };
  },
  service_status: ({ structuredContent }: CallToolResult) => serviceStatusOutput.parse(structuredContent),
  reliability: ({ structuredContent }: CallToolResult) => reliabilityOutput.parse(structuredContent),
  road_events: ({ structuredContent }: CallToolResult) => roadEventsOutput.parse(structuredContent),
  park_and_ride: ({ structuredContent }: CallToolResult) => parkAndRideOutput.parse(structuredContent),
  commute_advice: (result: CallToolResult) => ({ ...commuteAdviceOutput.parse(result.structuredContent), ...tripMeta(result) }),
} satisfies Record<ToolName, (result: CallToolResult) => unknown>;

function tripMeta({ _meta }: CallToolResult) {
  const meta = commuteAdviceMeta.parse(_meta);
  return { paths: meta['ottawamcp/paths'], search: meta['ottawamcp/search'] };
}

export type ToolAnswer<T extends ToolName> = ReturnType<(typeof readAnswer)[T]>;
export type ToolFailure = { readonly code: ToolErrorCode | 'INTERNAL' | 'NETWORK' | 'RATE_LIMITED'; readonly message: string };
export type ToolReply<T extends ToolName = ToolName> =
  | { readonly ok: true; readonly answer: ToolAnswer<T>; readonly ms: number }
  | { readonly ok: false; readonly error: ToolFailure; readonly ms: number };

export type ToolCaller = <T extends ToolName>(request: Extract<ToolRequest, { tool: T }>) => Promise<ToolReply<T>>;

/** Starts an MCP server from `createServer` in this process and returns a way to call its tools as an MCP client. */
export async function connectTools(createServer: ServerFactory): Promise<ToolCaller> {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ottawamcp-web', version: '0.1.0' });
  await createServer().connect(serverEnd);
  await client.connect(clientEnd);

  return (async ({ tool, arguments: input }: ToolRequest) => {
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    try {
      const result = await client.callTool({ name: tool, arguments: input });
      if (!result.isError) {
        // A brief answer leaves out fields that `commuteAdviceOutput` requires. The server has already checked it against the schema it publishes.
        const brief = tool === 'commute_advice' && input.brief;
        const answer = brief ? { ...z.looseObject({}).parse(result.structuredContent), ...tripMeta(result) } : readAnswer[tool](result);
        return { ok: true, answer, ms: elapsed() };
      }
      const text = result.content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');
      const error = parseToolErrorText(text);
      if (error) return { ok: false, error, ms: elapsed() };
      console.error(`${tool} failed: ${text}`);
    } catch (error) {
      console.error(`${tool} failed`, error);
    }
    return { ok: false, error: { code: 'INTERNAL', message: 'The tool failed. See the server log.' }, ms: elapsed() };
  }) as ToolCaller;
}
