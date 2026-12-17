import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { decodePolyline } from '../src/polyline.ts';
import { createServerFactory } from '../src/server.ts';
import { commuteAdviceMeta, commuteAdviceOutput } from '../src/tools/commute-advice.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { place, type Spot, tinyCity } from './tiny-city.ts';

const nearby = ({ lat, lon }: { lat: number; lon: number }, spot: Spot) => {
  const { latitude, longitude } = place(spot);
  return Math.abs(lat - latitude) < 2e-5 && Math.abs(lon - longitude) < 2e-5;
};

test('the result metadata has the path of every leg, in travel order, and the model-facing result does not', async () => {
  // Bus 7 turns a corner between A and B. The O-Train runs from C, 200 m from B, to D. Both continue past where the rider gets off.
  const city = await tinyCity({
    stops: { Z: [0, -2000], A: [0, 0], B: [2000, 2000], Y: [4000, 2000], C: [2000, 2200], D: [2000, 9000], X: [2000, 12000] },
    trips: [
      { route: '7', calls: ['Z 07:50', 'A 08:00', 'B 08:10', 'Y 08:15'], along: [[0, -2000], [0, 2000], [4000, 2000]] },
      { route: 'L1', calls: ['C 08:20', 'D 08:30', 'X 08:35'], along: [[2000, 2200], [2000, 12000]] },
    ],
  });
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const server = createServerFactory({ dbPath: city.dbPath, traffic: createTrafficFeeds(async () => ({ events: [] })) })();
  const client = new Client({ name: 'paths-test', version: '0.0.0' });
  await server.connect(serverEnd);
  await client.connect(clientEnd);
  const start: Spot = [-100, 0];
  const answer = await client.callTool({
    name: 'commute_advice',
    arguments: { from: place(start), to: city.stop('D'), depart_at: '2027-03-09T07:30' },
  });
  await client.close();

  const [option] = commuteAdviceOutput.parse(answer.structuredContent).options;
  assert.deepEqual(option?.legs.map((leg) => (leg.kind === 'ride' ? leg.route : 'walk')), ['walk', '7', 'walk', 'L1']);
  const paths = commuteAdviceMeta.parse(answer._meta)['ottawamcp/paths'][0]!;
  const expected: Spot[][] = [
    [start, [0, 0]],
    [[0, 0], [0, 2000], [2000, 2000]],
    [[2000, 2000], [2000, 2200]],
    [[2000, 2200], [2000, 9000]],
  ];
  assert.equal(paths.length, expected.length);
  for (const [i, spots] of expected.entries()) {
    const path = decodePolyline(paths[i]!);
    assert.ok(path.length === spots.length && path.every((point, p) => nearby(point, spots[p]!)), `leg ${i}: ${JSON.stringify(path)}`);
  }
  assert.ok(!JSON.stringify([answer.structuredContent, answer.content]).includes(paths[1]!));
});
