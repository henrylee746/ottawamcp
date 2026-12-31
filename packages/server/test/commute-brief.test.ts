import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { createServiceAlertFeed } from '../src/live/service-alerts.ts';
import { createServerFactory } from '../src/server.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceOutput, commuteAdviceReply, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { liveFeedBytes, unix } from './live-feed-bytes.ts';
import { place, type Spot, tinyCity } from './tiny-city.ts';

const NOW = Temporal.Instant.from('2027-03-09T07:30-05:00');

const ALERTS = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>OC Transpo - Live Updates</title>
<item><title><![CDATA[Snow detour: Route 7]]></title><pubDate>Mon, 08 Mar 2027 06:15:00 EST</pubDate><category><![CDATA[Detours]]></category>
<category><![CDATA[affectedRoutes-7]]></category><link>https://www.octranspo.com/e/1</link>
<description><![CDATA[March 08 2027 - <p>Route 7 is detoured because of snow.</p>]]></description><guid>https://www.octranspo.com/e/1</guid></item>
</channel></rss>`;

function event(id: number, [east, north]: Spot) {
  const { latitude, longitude } = place([east, north]);
  return {
    id,
    eventType: 'CONSTRUCTION',
    status: 'ACTIVE',
    priority: 'HIGH',
    headline: `Event ${id}`,
    message: `Message ${id}`,
    lanes: 'right lane closed',
    schedule: [],
    geodata: { type: 'POINT', coordinates: `[${longitude}, ${latitude}]` },
    updated: '2027-03-09 07:00:00',
  };
}

/** Bus 7 from A to B has a road event, an alert and a live prediction. The O-Train from B to C has none of them. Stop A is known to take a wheelchair. */
async function setup() {
  const city = await tinyCity({
    stops: { A: [0, 0], B: [3000, 0], C: [6000, 0] },
    wheelchair: { A: 1 },
    trips: [
      { route: '7', calls: ['A 08:00', 'B 08:10'], along: [[0, 0], [3000, 0]], wheelchair: 1 },
      { route: 'L1', calls: ['B 08:15', 'C 08:25'], along: [[3000, 0], [6000, 0]] },
    ],
  });
  const live = createLiveFeed('key', async () => liveFeedBytes('07:29', [{ trip: 'trip0', calls: [{ sequence: 0, depart: '08:03' }, { sequence: 1, arrive: '08:13' }] }]), () => unix('07:30') * 1000);
  const alerts = createServiceAlertFeed(async () => ALERTS, () => NOW.epochMilliseconds);
  const traffic = createTrafficFeeds(async () => ({ events: [event(1, [1500, 20])] }));
  return { city, live, alerts, traffic };
}

async function advise(extra: Record<string, unknown>) {
  const { city, live, alerts, traffic } = await setup();
  const input = commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('C'), depart_at: '2027-03-09T07:30', ...extra });
  return (await commuteAdvice({ schedule: city.schedule, live, alerts, traffic, now: NOW }, input)).result;
}

describe('commute_advice brief', () => {
  test('is off by default, and then every field is there', async () => {
    const result = commuteAdviceOutput.parse(await advise({}));
    assert.deepEqual(result, commuteAdviceOutput.parse(await advise({ brief: false })));
    const [bus, train] = result.options[0]!.legs.filter((leg) => leg.kind === 'ride');
    assert.ok(bus?.kind === 'ride' && train?.kind === 'ride');
    assert.equal(bus.road_events[0]?.message, 'Message 1');
    assert.match(bus.service_alerts[0]?.description ?? '', /detoured because of snow/);
    assert.deepEqual(train.road_events, []);
    assert.equal(train.from.wheelchair_boarding, 'unknown');
    assert.equal(train.from.platform, null);
    assert.equal(train.scheduled_depart, '2027-03-09T08:15:00-05:00');
    assert.ok('park_and_ride' in result.options[0]!);
  });

  test('leaves out what says nothing and shortens road events and alerts, and changes no other value', async () => {
    const full = commuteAdviceOutput.parse(await advise({}));
    const brief = commuteAdviceReply.parse(await advise({ brief: true }));
    assert.deepEqual(brief.options.length, full.options.length);
    const [bus, train] = brief.options[0]!.legs.filter((leg) => leg.kind === 'ride');
    assert.ok(bus?.kind === 'ride' && train?.kind === 'ride');
    // The bus is live, so its scheduled times differ from the live ones and stay. Its alert and road event lose their long text.
    assert.equal(bus.status, 'predicted');
    assert.equal(bus.scheduled_depart, '2027-03-09T08:00:00-05:00');
    assert.deepEqual(bus.road_events, [{ id: 1, type: 'CONSTRUCTION', priority: 'HIGH', headline: 'Event 1', distance_m: 20, timing: 'unknown' }]);
    assert.deepEqual(Object.keys(bus.service_alerts?.[0] ?? {}).sort(), ['header', 'id', 'kind', 'published', 'routes', 'stations', 'stops']);
    assert.equal(bus.from.wheelchair_boarding, 'yes');
    // The O-Train is on the timetable with nothing known about it.
    assert.deepEqual(Object.keys(train).sort(), ['agency', 'arrive', 'depart', 'from', 'headsign', 'kind', 'mode', 'route', 'status', 'to', 'trip_id']);
    assert.deepEqual(train.from, { stop_code: '1002', name: 'B' });
    assert.ok(!('park_and_ride' in brief.options[0]!));
    // Everything kept is as in the full answer.
    const { options: _full, ...fullRest } = full;
    const { options: _brief, ...briefRest } = brief;
    assert.deepEqual(briefRest, fullRest);
    assert.deepEqual(brief.options.map(({ leave_at, arrive_at, labels, transfers }) => [leave_at, arrive_at, labels, transfers]), full.options.map(({ leave_at, arrive_at, labels, transfers }) => [leave_at, arrive_at, labels, transfers]));
  });

  test('the text is shorter, and still has the headline of a road event and of an alert', async () => {
    const full = commuteAdviceText(commuteAdviceOutput.parse(await advise({})));
    const brief = commuteAdviceText(commuteAdviceReply.parse(await advise({ brief: true })));
    assert.ok(brief.length < full.length);
    assert.match(full, /Event 1\. Message 1/);
    assert.match(full, /OC Transpo alert: Snow detour: Route 7\. .*detoured because of snow.* https:\/\/www\.octranspo\.com\/e\/1/);
    assert.match(brief, /: Event 1\.\n/);
    assert.doesNotMatch(brief, /Message 1|detoured because of snow|octranspo\.com\/e\/1/);
    assert.match(brief, /OC Transpo alert: Snow detour: Route 7\n/);
    assert.match(brief, /08:03 Route 7 to 7 headsign from A, off at B 08:13 \(not started yet, expected 3 min late\), wheelchair: vehicle yes, boarding stop yes/);
  });

  test('is on the tool the server registers, and its reply passes the output schema', async () => {
    const { city, live, alerts, traffic } = await setup();
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    await createServerFactory({ dbPath: city.dbPath, traffic, live, alerts })().connect(serverEnd);
    const client = new Client({ name: 'brief-test', version: '0.0.0' });
    await client.connect(clientEnd);
    const tool = (await client.listTools()).tools.find(({ name }) => name === 'commute_advice');
    const brief = (tool?.inputSchema.properties as Record<string, { type?: string; default?: unknown; description?: string }>).brief;
    assert.equal(brief?.type, 'boolean');
    assert.equal(brief?.default, false);
    assert.match(brief?.description ?? '', /shorter answer/);
    const args = { from: city.stop('A'), to: city.stop('C'), depart_at: '2027-03-09T07:30' };
    const full = await client.callTool({ name: 'commute_advice', arguments: args });
    const short = await client.callTool({ name: 'commute_advice', arguments: { ...args, brief: true } });
    await client.close();
    assert.ok(!full.isError && !short.isError);
    assert.ok(JSON.stringify(short.structuredContent).length < JSON.stringify(full.structuredContent).length);
    assert.ok(JSON.stringify(short.content).length < JSON.stringify(full.content).length);
    assert.deepEqual(short._meta, full._meta);
  });
});
