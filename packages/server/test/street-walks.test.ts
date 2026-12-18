import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { decodePolyline } from '../src/polyline.ts';
import { createServerFactory } from '../src/server.ts';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { openStreets, writeStreetGraph } from '../src/streets/streets-file.ts';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceMeta, commuteAdviceOutput } from '../src/tools/commute-advice.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { place, type Spot, streetGraph, tinyCity, type TinyCity } from './tiny-city.ts';

const NOW = Temporal.Instant.from('2027-03-09T07:30-05:00');
const traffic = createTrafficFeeds(async () => ({ events: [] }));
const ESTIMATED = 'Walks inside a station, or where no streets are mapped, are estimated from straight-line distance.';
const FOLLOWS_STREETS = 'Walks follow streets and paths from OpenStreetMap, at an average walking speed.';

const advise = ({ schedule }: TinyCity, input: Record<string, unknown>) =>
  commuteAdvice({ schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now: NOW }, commuteAdviceInput.parse(input));

const walks = (result: Awaited<ReturnType<typeof advise>>['result']) =>
  result.options.map((option) => option.legs.flatMap((leg) => (leg.kind === 'walk' ? [leg.metres] : [])));

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) <= 2, `${actual} is not about ${expected}`);

/** Home is 300 m south of stop A, across a river. The only bridge is 200 m east. */
const HOME: Spot = [0, -300];
const SOUTH_BANK: Spot[] = [[-600, -300], HOME, [200, -300]];
const NORTH_BANK: Spot[] = [[-600, 0], [0, 0], [200, 0], [9000, 0]];
const BRIDGE: Spot[] = [[200, -300], [200, 0]];
const BUS = [{ route: '7', calls: ['A 08:00', 'B 08:10'] }];
const STOPS: Record<string, Spot> = { A: [0, 0], B: [9000, 0] };

describe('walks along streets', () => {
  test('go round by the bridge, in distance, time and the line on the map', async () => {
    const city = await tinyCity({ stops: STOPS, trips: BUS, streets: [SOUTH_BANK, NORTH_BANK, BRIDGE] });
    const { result, meta } = await advise(city, { from: place(HOME), to: city.stop('B') });
    const [option] = result.options;
    near(option!.walk_metres, 700);
    // 700 m at 1.2 m/s is 584 s before the 08:00 bus.
    near(Temporal.Instant.from(option!.leave_at).until('2027-03-09T08:00-05:00').total('seconds'), 584);
    const path = decodePolyline(meta['ottawamcp/paths'][0]![0]!);
    for (const spot of [HOME, [200, -300], [200, 0], [0, 0]] satisfies Spot[]) {
      const { latitude, longitude } = place(spot);
      assert.ok(path.some(({ lat, lon }) => Math.abs(lat - latitude) < 2e-5 && Math.abs(lon - longitude) < 2e-5), `misses ${spot}`);
    }
    assert.ok(result.notes.includes(FOLLOWS_STREETS) && !result.notes.includes(ESTIMATED));
  });

  test('do not reach a stop across a river without a bridge nearby', async () => {
    const farBridge: Spot[] = [[-600, -300], [-600, -2000], [-3000, -2000], [-3000, 0], [-600, 0]];
    const city = await tinyCity({ stops: STOPS, trips: BUS, streets: [SOUTH_BANK, NORTH_BANK, farBridge] });
    const { result, meta } = await advise(city, { from: place(HOME), to: city.stop('B') });
    assert.deepEqual(result.options, []);
    assert.equal(meta['ottawamcp/search'].no_transit, 'no_stop_near_origin');
  });

  test('start partway along a street, not at its ends', async () => {
    const city = await tinyCity({ stops: STOPS, trips: BUS, streets: [NORTH_BANK] });
    const { result } = await advise(city, { from: place([-350, 0]), to: city.stop('B') });
    near(result.options[0]!.walk_metres, 350);
  });

  test('are estimated, and say so, for a place off the map', async () => {
    const city = await tinyCity({ stops: STOPS, trips: BUS, streets: [NORTH_BANK] });
    const { result } = await advise(city, { from: place([0, -500]), to: city.stop('B') });
    near(result.options[0]!.walk_metres, 650);
    assert.ok(result.notes.includes(ESTIMATED) && !result.notes.includes(FOLLOWS_STREETS));
  });

  test('close places get a walk-only option along the streets', async () => {
    const city = await tinyCity({ stops: STOPS, trips: BUS, streets: [SOUTH_BANK, NORTH_BANK, BRIDGE] });
    const { result } = await advise(city, { from: place(HOME), to: place([0, 0]) });
    assert.equal(result.options.length, 1);
    near(result.options[0]!.walk_metres, 700);
  });

  test('follow a hairpin when a larger street is 5 km away', async () => {
    // Ends are 50 m apart. The way out to the tip and back is about 2050 m.
    const west: Spot = [0, 0];
    const east: Spot = [50, 0];
    const hairpin: Spot[] = [west, [25, 1025], east];
    const avenue: Spot[] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => [i * 100, 5000]);
    const city = await tinyCity({
      stops: { A: avenue[0]!, B: avenue[7]! },
      trips: BUS,
      streets: [hairpin, avenue],
    });
    const { result } = await advise(city, { from: place(west), to: place(east) });
    near(result.options[0]!.walk_metres, 2051);
    assert.ok(result.notes.includes(FOLLOWS_STREETS) && !result.notes.includes(ESTIMATED));
  });
});

describe('changing vehicles', () => {
  // P and Q face each other 100 m apart. The mapped way between them is 500 m.
  const change = (platformOf: Record<string, string>) =>
    tinyCity({
      stops: { A: [-9000, 0], P: [0, 0], Q: [0, 100], D: [9000, 100] },
      platformOf,
      trips: [
        { route: '1', calls: ['A 08:00', 'P 08:20'] },
        { route: '2', calls: ['Q 08:24', 'D 08:40'] },
        { route: '2', calls: ['Q 08:54', 'D 09:10'] },
      ],
      streets: [[[-9000, 0], [0, 0], [200, 0], [200, 100], [0, 100]], [[200, 100], [9000, 100]]],
    });
  const boards = async (city: TinyCity) => {
    const { result } = await advise(city, { from: city.stop('A'), to: city.stop('D') });
    return { at: result.options[0]?.legs.at(-1)?.depart.slice(11, 16), walks: walks(result)[0] };
  };

  test('between two stops takes as long as the streets do', async () => {
    const { at, walks: [metres] = [] } = await boards(await change({}));
    assert.equal(at, '08:54');
    near(metres!, 500);
  });

  test('inside one station does not trust a mapped way longer than the estimate', async () => {
    const { at, walks: [metres] = [] } = await boards(await change({ Q: 'P' }));
    assert.equal(at, '08:24');
    near(metres!, 130);
  });
});

describe('the streets file', () => {
  const file = () => join(mkdtempSync(join(tmpdir(), 'ottawamcp-streets-')), 'streets.sqlite');

  test('is used by the server it is given to', async () => {
    const city = await tinyCity({ stops: STOPS, trips: BUS });
    const streetsPath = file();
    writeStreetGraph(streetsPath, streetGraph([SOUTH_BANK, NORTH_BANK, BRIDGE]));
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'streets-test', version: '0.0.0' });
    await createServerFactory({ dbPath: city.dbPath, streetsPath, traffic })().connect(serverEnd);
    await client.connect(clientEnd);
    const answer = await client.callTool({
      name: 'commute_advice',
      arguments: { from: place(HOME), to: city.stop('B'), depart_at: '2027-03-09T07:30' },
    });
    await client.close();
    near(commuteAdviceOutput.parse(answer.structuredContent).options[0]!.walk_metres, 700);
    assert.ok(decodePolyline(commuteAdviceMeta.parse(answer._meta)['ottawamcp/paths'][0]![0]!).length > 2);
  });

  test('is optional, and a file in another format counts as none', () => {
    const path = file();
    assert.equal(openStreets(path), null);
    writeStreetGraph(path, streetGraph([NORTH_BANK]));
    assert.ok(openStreets(path));
    const db = new DatabaseSync(path);
    db.exec('PRAGMA user_version = 999');
    db.close();
    assert.equal(openStreets(path), null);
  });
});
