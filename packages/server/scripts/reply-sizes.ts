/**
 * Measures how large each tool's reply is, through the real MCP tool handlers and an in-memory client.
 * Offline: a small invented city (test/tiny-city.ts), fixed traffic and live feeds, fixed arguments, so one call per tool is one sample.
 *
 *   node scripts/reply-sizes.ts            # every tool with its default arguments
 *   node scripts/reply-sizes.ts --brief    # adds brief: true to each tool whose input schema has a `brief` property
 *   node scripts/reply-sizes.ts --json     # the same rows as JSON
 *   node scripts/reply-sizes.ts --dump     # the full replies, to diff one build of the server against another
 *
 * A reply is what a model reads: the text content plus the structured content. `_meta` (map paths) is counted apart, because a model does not read it.
 * Tokens are approximate: characters / 4.
 */
import 'temporal-polyfill/global';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createLiveFeed } from '../src/live/live-feed.ts';
import type { PlaceSearch } from '../src/places/place-index.ts';
import { createServerFactory } from '../src/server.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { liveFeedBytes, vehicleFeedBytes } from '../test/live-feed-bytes.ts';
import { place, type Spot, tinyCity } from '../test/tiny-city.ts';

const flags = new Set(process.argv.slice(2));
const brief = flags.has('--brief');

// A 12 km corridor of 9 stops. Bus 7 runs the whole way every 10 minutes, the O-Train L1 skips between the ends, and bus 8 branches north at Stop 5.
const NAMES = ['Rideau', 'Bank / Rideau', 'Lyon', 'Bayview', 'Hurdman', 'Tremblay', 'St-Laurent', 'Cyrville', 'Blair'];
const spotOf = (i: number): Spot => [i * 1500, 0];
const stops = Object.fromEntries([...NAMES.map((name, i) => [name, spotOf(i)] as const), ['Hospital', [6000, 2500]], ['Campus', [6000, 5000]]]);
const clockAt = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const departures = Array.from({ length: 13 }, (_, k) => 7 * 60 + k * 10);
const city = await tinyCity({
  stops,
  trips: [
    ...departures.map((start) => ({
      route: '7',
      calls: NAMES.map((name, i) => `${name} ${clockAt(start + i * 3)}`),
      along: NAMES.map((_, i) => spotOf(i)),
    })),
    ...departures.map((start) => ({
      route: 'L1',
      calls: [0, 4, 8].map((i, n) => `${NAMES[i]!} ${clockAt(start + n * 5)}`),
      along: [spotOf(0), spotOf(4), spotOf(8)],
    })),
    ...departures.map((start) => ({
      route: '8',
      calls: [`Tremblay ${clockAt(start + 15)}`, `Hospital ${clockAt(start + 21)}`, `Campus ${clockAt(start + 28)}`],
      along: [spotOf(5), [6000, 2500] as Spot, [6000, 5000] as Spot],
    })),
  ],
});

const roadEvent = (id: number, spot: Spot, type: string, headline: string) => ({
  id,
  eventType: type,
  status: 'ACTIVE',
  priority: id % 2 === 0 ? 'HIGH' : 'MEDIUM',
  headline,
  message: `${headline} between the two nearest cross streets. Expect delays and follow the signed detour.`,
  mainStreet: 'Bank',
  crossStreet1: 'Lyon',
  crossStreet2: 'Bayview',
  lanes: 'right lane closed',
  schedule: [],
  geodata: { type: 'POINT', coordinates: `[${place(spot).longitude}, ${place(spot).latitude}]` },
  updated: '2027-03-09 07:00:00',
});
const events = [
  roadEvent(1, [1500, 40], 'CONSTRUCTION', 'Watermain replacement'),
  roadEvent(2, [4500, 30], 'CONSTRUCTION', 'Bridge deck repair'),
  roadEvent(3, [7500, 20], 'INCIDENT', 'Collision blocking a lane'),
  roadEvent(4, [10500, 50], 'SPECIAL_EVENT', 'Marathon route closures'),
  roadEvent(5, [6000, 3000], 'CONSTRUCTION', 'Sidewalk replacement'),
];
const lot = (id: number, name: string, spot: Spot) => ({
  id,
  name,
  latitude: place(spot).latitude,
  longitude: place(spot).longitude,
  capacity: 400,
  accessible_capacity: 8,
  permits_required: id === 1,
  permits_available: true,
  free_parking_available: true,
  notes: 'Permits are required to park in this lot on weekdays before 11 am.',
  location_details: `${name} Park & Ride is on the corridor, with a bus stop at the entrance.`,
  externalLink: 'https://www.octranspo.com/en/our-services/park-ride/',
});
const lots = { park_and_rides: [lot(1, 'Hurdman', spotOf(4)), lot(2, 'Blair', spotOf(8)), lot(3, 'Lyon', spotOf(2))] };
const traffic = createTrafficFeeds(async (url) => (url.includes('/park_and_ride') ? lots : { events }));

const NOW_MS = Temporal.Instant.from('2027-03-09T07:30-05:00').epochMilliseconds;
const live = createLiveFeed(
  'key',
  async (kind) =>
    kind === 'buses'
      ? vehicleFeedBytes('07:29', [
          { trip: 'trip2', route: '7', number: '4101', latitude: place(spotOf(2)).latitude, longitude: place(spotOf(2)).longitude, bearing: 90, seen: '07:29' },
          { trip: 'trip3', route: '7', number: '4102', latitude: place(spotOf(4)).latitude, longitude: place(spotOf(4)).longitude, bearing: 90, seen: '07:29' },
        ])
      : liveFeedBytes('07:29', []),
  () => NOW_MS,
);
const places: PlaceSearch = {
  async search(query, { limit }) {
    return Array.from({ length: limit }, (_, i) => ({
      name: `${query} ${i + 1}`,
      nameEn: `${query} ${i + 1}`,
      nameFr: null,
      address: `${100 + i} Bank Street, Ottawa`,
      latitude: place(spotOf(i)).latitude,
      longitude: place(spotOf(i)).longitude,
    }));
  },
};

type Call = { tool: string; args: Record<string, unknown> };
const from = place([-200, 0]);
const to = { stop_code: city.stop('Blair').stop_code };
const CALLS: Call[] = [
  { tool: 'commute_advice', args: { from, to, depart_at: '2027-03-09T07:30', park_and_ride: true } },
  { tool: 'next_departures', args: { stop_code: city.stop('Bank / Rideau').stop_code, at: '2027-03-09T07:30', limit: 10 } },
  { tool: 'stop_schedule', args: { stop_code: city.stop('Bank / Rideau').stop_code, date: '2027-03-09' } },
  { tool: 'live_buses', args: { route: '7' } },
  { tool: 'road_events', args: { ...place([4500, 0]), radius_m: 20000 } },
  { tool: 'park_and_ride', args: { ...place([3000, 0]) } },
  { tool: 'find_stop', args: { query: 'Rideau' } },
  { tool: 'find_route', args: { query: '7' } },
  { tool: 'route_schedule', args: { route: '7', date: '2027-03-09' } },
  { tool: 'find_place', args: { query: 'City Hall' } },
  { tool: 'service_status', args: { route: '7' } },
  { tool: 'reliability', args: { route: '7' } },
];

const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
const server = createServerFactory({ dbPath: city.dbPath, traffic, live, places })();
const client = new Client({ name: 'reply-sizes', version: '0.0.0' });
await server.connect(serverEnd);
await client.connect(clientEnd);

const listed = (await client.listTools()).tools;
const registered = new Set(listed.map((tool) => tool.name));
const hasBrief = (name: string) => 'brief' in ((listed.find((tool) => tool.name === name)?.inputSchema.properties as object | undefined) ?? {});
for (const name of registered) if (!CALLS.some((call) => call.tool === name)) throw new Error(`tool ${name} has no sample call in this script`);

const rows = [];
const dump: unknown[] = [];
for (const { tool, args } of CALLS) {
  const result = await client.callTool({ name: tool, arguments: brief && hasBrief(tool) ? { ...args, brief: true } : args });
  if (result.isError) throw new Error(`${tool} failed: ${JSON.stringify(result.content)}`);
  dump.push({ tool, content: result.content, structuredContent: result.structuredContent, _meta: result._meta });
  const text = JSON.stringify(result.content).length;
  const structured = JSON.stringify(result.structuredContent ?? null).length;
  const meta = JSON.stringify(result._meta ?? null).length;
  rows.push({ tool, brief: brief && hasBrief(tool), text, structured, chars: text + structured, tokens: Math.round((text + structured) / 4), meta });
}
await client.close();
if (flags.has('--dump')) {
  console.log(JSON.stringify(dump, null, 1));
  process.exit(0);
}
rows.sort((a, b) => b.chars - a.chars);

if (flags.has('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  const pad = (value: string | number, width: number) => String(value).padStart(width);
  console.log(`${brief ? 'brief mode where a tool has it' : 'default arguments'}; tokens ~ chars / 4; chars = text + structured content, meta is not read by a model`);
  console.log(`${'tool'.padEnd(16)}${pad('text', 8)}${pad('structured', 12)}${pad('chars', 8)}${pad('~tokens', 9)}${pad('meta', 8)}`);
  for (const r of rows) console.log(`${r.tool.padEnd(16)}${pad(r.text, 8)}${pad(r.structured, 12)}${pad(r.chars, 8)}${pad(r.tokens, 9)}${pad(r.meta, 8)}`);
  const total = rows.reduce((sum, r) => sum + r.chars, 0);
  console.log(`${'total'.padEnd(16)}${pad('', 8)}${pad('', 12)}${pad(total, 8)}${pad(Math.round(total / 4), 9)}`);
}
