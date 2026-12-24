import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createLiveFeed } from '../src/live/live-feed.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { createServerFactory } from '../src/server.ts';
import { liveBusesInput, liveBusesMeta, liveBusMeta } from '../src/tools/live-buses.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { liveFeedBytes, unix, type Update, vehicleFeedBytes } from './live-feed-bytes.ts';
import { place, type Spot, tinyCity } from './tiny-city.ts';

/** 3 km east, a corner at B, then 3 km north, at 10 m/s. */
const corner = (route = '7') =>
  tinyCity({
    stops: { A: [0, 0], B: [3000, 0], C: [3000, 3000] },
    trips: [{ route, calls: ['A 08:00', 'B 08:05', 'C 08:10'], along: [[0, 0], [3000, 0], [3000, 3000]] }],
  });
const ON_TIME: Update = { trip: 'trip0', calls: [{ sequence: 1, arrive: '08:05' }, { sequence: 2, arrive: '08:10' }] };
const RUN = '20270309:trip0';

const feedOf = (spot: Spot, { seen = '08:04', update = ON_TIME, trip = 'trip0', route = '7', madeAt = '08:04' } = {}) =>
  createLiveFeed(
    'key',
    async (kind) => (kind === 'trips' ? liveFeedBytes(madeAt, [update]) : vehicleFeedBytes(madeAt, [{ trip, route, number: '4601', ...place(spot), seen }])),
    () => unix(madeAt) * 1000,
  );

/** The track of the one bus, as [seconds after `seen`, metres, metres east, metres north]. */
async function trackOf(schedule: Schedule, spot: Spot, options: Parameters<typeof feedOf>[1] = {}) {
  const feed = feedOf(spot, options);
  const run = `20270309:${options.trip ?? 'trip0'}`;
  const meta = liveBusMeta({ schedule, live: await feed.buses(), trips: await feed.trips() }, liveBusesInput.parse({ trip_ids: [run] }));
  const track = liveBusesMeta.parse(meta)['ottawamcp/tracks'][run]?.['4601'];
  const origin = place([0, 0]);
  const unit = place([1000, 1000]);
  return track?.map(([at, metres, lon, lat]) => [
    Math.round(at - unix(options.seen ?? '08:04')),
    metres,
    ((lon - origin.longitude) / (unit.longitude - origin.longitude)) * 1000,
    ((lat - origin.latitude) / (unit.latitude - origin.latitude)) * 1000,
  ]);
}

function near(actual: number[][] | undefined, expected: number[][]) {
  assert.ok(actual);
  assert.equal(actual.length, expected.length, JSON.stringify(actual));
  for (const [i, values] of expected.entries()) {
    for (const [j, value] of values.entries()) assert.ok(Math.abs(actual[i]![j]! - value) < 10, JSON.stringify(actual));
  }
}

describe('bus tracks', () => {
  test('an OC Transpo bus is where its predicted times put it, follows the corner and ends 180 s after the report', async () => {
    const { schedule } = await corner();
    near(await trackOf(schedule, [2000, 0]), [[0, 2400, 2400, 0], [60, 3000, 3000, 0], [180, 4200, 3000, 1200]]);
  });

  test('a bus ahead of its predicted times waits at its report', async () => {
    const { schedule } = await corner();
    near(await trackOf(schedule, [2900, 0]), [[0, 2900, 2900, 0], [50, 2900, 2900, 0], [60, 3000, 3000, 0], [180, 4200, 3000, 1200]]);
  });

  test('an STO bus starts from its report and moves at the predicted speed', async () => {
    const { schedule } = await corner();
    const sto: Schedule = {
      ...schedule,
      tripTimes: (id) => {
        const times = schedule.tripTimes(id);
        return times && { ...times, agency: 'sto' };
      },
    };
    near(await trackOf(sto, [2000, 0]), [[0, 2000, 2000, 0], [100, 3000, 3000, 0], [180, 3800, 3000, 800]]);
  });

  test('a street used in both directions keeps the bus on the leg it is due on', async () => {
    const { schedule } = await tinyCity({
      stops: { A: [0, 0], B: [5000, 0], C: [0, 10] },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10', 'C 08:20'], along: [[0, 0], [5000, 0], [5000, 10], [0, 10]] }],
    });
    const update: Update = { trip: 'trip0', calls: [{ sequence: 1, arrive: '08:10' }, { sequence: 2, arrive: '08:20' }] };
    const out = await trackOf(schedule, [1000, 9], { seen: '08:02', madeAt: '08:02', update });
    assert.ok(out && Math.abs(out[0]![1]! - 1000) < 10);
    const back = await trackOf(schedule, [1000, 1], { seen: '08:18', madeAt: '08:18', update });
    assert.ok(back && Math.abs(back[0]![1]! - 9010) < 10);
  });

  test('there is none for a bus more than 1000 m along its route from where it is expected', async () => {
    const { schedule } = await corner();
    // Expected at 2400 m.
    assert.ok(await trackOf(schedule, [1500, 0]));
    assert.equal(await trackOf(schedule, [1300, 0]), undefined);
    assert.ok(await trackOf(schedule, [3000, 300]));
    assert.equal(await trackOf(schedule, [3000, 500]), undefined);
  });

  test('a closer match too far along the route does not hide the one near where the bus is expected', async () => {
    const { schedule } = await tinyCity({
      stops: { A: [0, 0], B: [5000, 0], C: [0, 10] },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10', 'C 08:20'], along: [[0, 0], [5000, 0], [5000, 10], [0, 10]] }],
    });
    const update: Update = { trip: 'trip0', calls: [{ sequence: 1, arrive: '08:10' }, { sequence: 2, arrive: '08:20' }] };
    // Expected at 4500 m. The way back passes closer, at 6010 m.
    const track = await trackOf(schedule, [4000, 9], { seen: '08:09', madeAt: '08:09', update });
    assert.ok(track && Math.abs(track[0]![1]! - 4500) < 10, JSON.stringify(track));
  });

  test('there is none without a prediction, a timetable trip, a bus on its route, or a bus that is moving', async () => {
    const { schedule } = await corner();
    assert.ok(await trackOf(schedule, [2000, 140]));
    assert.equal(await trackOf(schedule, [2000, 200]), undefined);
    assert.equal(await trackOf(schedule, [2000, 0], { update: { trip: 'other' } }), undefined);
    assert.equal(await trackOf(schedule, [2000, 0], { update: { trip: 'trip0', cancelled: true } }), undefined);
    assert.equal(await trackOf(schedule, [2000, 0], { trip: '-120', update: { ...ON_TIME, trip: '-120' } }), undefined);
    assert.equal(await trackOf(schedule, [2000, 0], { route: '8', update: { ...ON_TIME, route: '8' } }), undefined);
    assert.equal(await trackOf((await corner('L1')).schedule, [2000, 0]), undefined);
    // Still at its first stop after the start: bus_notice says waiting_to_start.
    assert.equal(await trackOf(schedule, [0, 0]), undefined);
  });

  test('live_buses sends them beside an unchanged answer, and only for trip_ids', async () => {
    const city = await corner();
    const traffic = createTrafficFeeds(async () => ({ events: [] }));
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    await createServerFactory({ dbPath: city.dbPath, traffic, live: feedOf([2000, 0]) })().connect(serverEnd);
    const client = new Client({ name: 'track-test', version: '0.0.0' });
    await client.connect(clientEnd);
    const ask = async (input: Record<string, unknown>) => {
      const { content, structuredContent, _meta } = await client.callTool({ name: 'live_buses', arguments: input });
      return { content, structuredContent, tracks: liveBusesMeta.parse(_meta)['ottawamcp/tracks'] };
    };
    const [byTrip, byRoute, all] = [await ask({ trip_ids: [RUN] }), await ask({ route: '7' }), await ask({})];
    await client.close();
    assert.ok(byTrip.tracks[RUN]?.['4601']);
    assert.deepEqual([byRoute.tracks, all.tracks], [{}, {}]);
    assert.deepEqual([byTrip.structuredContent, byTrip.content], [byRoute.structuredContent, byRoute.content]);
    assert.equal((byTrip.structuredContent as { total: number }).total, 1);
  });
});
