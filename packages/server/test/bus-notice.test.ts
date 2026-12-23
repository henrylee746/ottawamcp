import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { createLiveFeed, type LiveFeed, mergeLiveFeeds } from '../src/live/live-feed.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import { watchBuses } from '../src/live/still-buses.ts';
import { createStoLiveFeed } from '../src/live/sto-feed.ts';
import { importGtfs } from '../src/schedule/import.ts';
import { openSchedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceReply, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { liveBuses, liveBusesInput, liveBusesOutput, liveBusesText } from '../src/tools/live-buses.ts';
import { nextDepartures, nextDeparturesInput, nextDeparturesOutput, nextDeparturesText } from '../src/tools/next-departures.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { FIXTURES } from './helpers.ts';
import { liveFeedBytes, unix, vehicleFeedBytes } from './live-feed-bytes.ts';
import { place, type Spot, tinyCity, type TinyCity } from './tiny-city.ts';

type Bus = Parameters<typeof vehicleFeedBytes>[1][number];
type Reading = Awaited<ReturnType<LiveFeed['buses']>>;

const OFF = { status: 'unavailable', reason: 'off' } as const;
const instant = (clock: string) => Temporal.Instant.fromEpochMilliseconds(unix(clock) * 1000);

const line = () =>
  tinyCity({
    stops: { A: [0, 0], B: [3000, 0], C: [6000, 0] },
    trips: [
      { route: '7', calls: ['A 08:05', 'B 08:15', 'C 08:25'] },
      { route: '7', calls: ['A 08:00', 'C 09:00'] },
    ],
  });

const MID_ROUTE: Spot = [1500, 0];
const bus = (seen: string, spot: Spot = MID_ROUTE, trip = 'trip0'): Bus => ({ trip, route: '7', number: '4601', ...place(spot), seen });

function feedOverTime(updates: Parameters<typeof liveFeedBytes>[1] = []) {
  let now = { clock: '08:00', buses: [] as Bus[] };
  const feed = createLiveFeed(
    'key',
    async (kind) => (kind === 'trips' ? liveFeedBytes(now.clock, updates) : vehicleFeedBytes(now.clock, now.buses)),
    () => unix(now.clock) * 1000,
  );
  return {
    trips: () => feed.trips(),
    read(clock: string, buses: readonly Bus[]): Promise<Reading> {
      now = { clock, buses: [...buses] };
      return feed.buses();
    },
  };
}

async function watched(city: TinyCity, polls: readonly (readonly [string, readonly Bus[]])[], trip = 'trip0') {
  const feed = feedOverTime();
  const notices = [];
  for (const [clock, buses] of polls) {
    const live = await feed.read(clock, buses);
    const result = liveBusesOutput.parse(liveBuses({ schedule: city.schedule, live }, liveBusesInput.parse({ trip_ids: [`20270309:${trip}`] })));
    notices.push(result.buses[0]?.bus_notice);
  }
  return notices;
}

const everyMinute = (from: string, count: number, spot: (i: number) => Spot = () => MID_ROUTE) =>
  Array.from({ length: count }, (_, i) => {
    const clock = Temporal.PlainTime.from(from).add({ minutes: i }).toString().slice(0, 5);
    return [clock, [bus(clock, spot(i))]] as const;
  });

async function departureNotice(city: TinyCity, clock: string, buses: readonly Bus[], trip = 'trip0') {
  const live = await feedOverTime().read(clock, buses);
  const result = nextDepartures(
    { schedule: city.schedule, live: OFF, buses: live, alerts: OFF, now: instant(clock) },
    nextDeparturesInput.parse({ ...city.stop('C'), limit: 5 }),
  );
  const departure = nextDeparturesOutput.parse(result).departures.find((row) => row.trip_id === `20270309:${trip}`);
  assert.ok(departure, `trip ${trip} is listed at ${clock}`);
  return departure.bus_notice;
}

const STUCK_5 = { state: 'stuck', stopped_minutes: 5 };

describe('a bus that may be stuck', () => {
  test('is flagged after 5 minutes at the same spot, not 4', async () => {
    const notices = await watched(await line(), everyMinute('08:10', 6));
    assert.deepEqual(notices, [null, null, null, null, null, STUCK_5]);
  });

  test('GPS jitter of a standing bus does not count as moving', async () => {
    const wobble: Spot[] = [[1500, 0], [1530, 10], [1480, -20], [1510, 25], [1470, 5], [1520, -15]];
    const notices = await watched(await line(), everyMinute('08:10', 6, (i) => wobble[i]!));
    assert.deepEqual(notices.at(-1), STUCK_5);
  });

  test('moving more than 50 m starts the count again', async () => {
    const notices = await watched(await line(), everyMinute('08:10', 8, (i) => (i < 2 ? [1400, 0] : MID_ROUTE)));
    assert.deepEqual(notices.slice(5), [null, null, STUCK_5]);
  });

  test('reports more than 3 minutes apart start the count again, as the bus may have left and come back', async () => {
    const polls = [['08:10', [bus('08:10')]] as const, ...everyMinute('08:14', 6)];
    const notices = await watched(await line(), polls);
    assert.deepEqual(notices, [null, null, null, null, null, null, STUCK_5]);
  });

  test('a bus that stops reporting gains no time, and its old position is not flagged for long', async () => {
    const city = await line();
    const silent = [...everyMinute('08:10', 4), ...['08:14', '08:15', '08:16'].map((clock) => [clock, [bus('08:13')]] as const)];
    assert.deepEqual((await watched(city, silent)).at(-1), null);
    const lastSeen = everyMinute('08:10', 6);
    assert.deepEqual((await watched(city, [...lastSeen, ['08:18', [bus('08:15')]]])).at(-1), STUCK_5);
    assert.deepEqual((await watched(city, [...lastSeen, ['08:19', [bus('08:15')]]])).at(-1), null);
  });

  test('a bus standing at either end of its trip, before it starts or long after it ends is not flagged', async () => {
    const city = await line();
    assert.deepEqual((await watched(city, everyMinute('08:10', 6, () => [5800, 0]))).at(-1), null);
    assert.deepEqual((await watched(city, everyMinute('08:00', 6))).at(-1), null);
    assert.deepEqual((await watched(city, everyMinute('08:35', 6))).at(-1), STUCK_5);
    assert.deepEqual((await watched(city, everyMinute('08:36', 6))).at(-1), null);
  });

  test('time spent standing before the trip starts does not count', async () => {
    const notices = await watched(await line(), everyMinute('07:55', 16));
    assert.deepEqual(notices.slice(-2), [null, STUCK_5]);
  });

  test('a bus on a trip the timetable does not have is never flagged', async () => {
    const extra = (clock: string) => ({ ...bus(clock), trip: '-120', route: '9' });
    const polls = everyMinute('08:10', 6).map(([clock]) => [clock, [extra(clock)]] as const);
    assert.deepEqual((await watched(await line(), polls, '-120')).at(-1), null);
  });

  test('next_departures and live_buses say so in their text', async () => {
    const city = await line();
    const feed = feedOverTime();
    let live: Reading = OFF;
    for (const [clock, buses] of everyMinute('08:10', 6)) live = await feed.read(clock, buses);
    const board = nextDepartures(
      { schedule: city.schedule, live: OFF, buses: live, alerts: OFF, now: instant('08:15') },
      nextDeparturesInput.parse({ ...city.stop('C'), limit: 1 }),
    );
    assert.deepEqual(board.departures[0]?.bus_notice, STUCK_5);
    const where = liveBuses({ schedule: city.schedule, live }, liveBusesInput.parse({}));
    assert.match(liveBusesText(where), /bus 4601: not near a stop .* at 08:15:00, may be stuck, not moved in 5 min/);
  });

  test('the server reads the bus feed every minute so the count spans visitors, and stops when asked', (t) => {
    t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
    const reads = { ocTranspo: 0, sto: 0 };
    const feed = (agency: keyof typeof reads) => ({ trips: async () => OFF, buses: async () => (reads[agency]++, OFF) });
    const watcher = watchBuses([feed('ocTranspo'), feed('sto')]);
    t.mock.timers.tick(59_999);
    assert.deepEqual(reads, { ocTranspo: 0, sto: 0 });
    t.mock.timers.tick(1);
    assert.deepEqual(reads, { ocTranspo: 1, sto: 1 });
    t.mock.timers.tick(60_000);
    assert.deepEqual(reads, { ocTranspo: 2, sto: 2 });
    watcher.stop();
    t.mock.timers.tick(60_000);
    assert.deepEqual(reads, { ocTranspo: 2, sto: 2 });
  });
});

/** How the text reply words trip0 at its last stop, with a prediction that leaves there at `predicted`. */
async function departureWords(city: TinyCity, clock: string, buses: readonly Bus[], predicted = '08:25') {
  const feed = feedOverTime([{ trip: 'trip0', calls: [{ sequence: 2, depart: predicted }] }]);
  const read = await feed.read(clock, buses);
  const trips = await feed.trips();
  const result = nextDepartures(
    { schedule: city.schedule, live: trips, buses: read, alerts: OFF, now: instant(clock) },
    nextDeparturesInput.parse({ ...city.stop('C'), limit: 1 }),
  );
  return /\((?:\d+) min, (.*)\)/.exec(nextDeparturesText(nextDeparturesOutput.parse(result)))?.[1];
}

describe('a bus trip that has just reached its start time', () => {
  const otherBus = (clock: string) => [bus(clock, [3000, 500], 'trip1')];

  test('is due to start, not on time, until no bus reporting takes over 2 minutes later', async () => {
    const city = await line();
    const words = (clock: string) => departureWords(city, clock, otherBus(clock.slice(0, 5)));
    assert.equal(await words('08:04:59'), 'not started yet');
    assert.equal(await words('08:05'), 'due to start');
    assert.equal(await words('08:06:59'), 'due to start');
    assert.equal(await words('08:07'), 'no bus reporting yet');
  });

  test('keeps its live words when its bus reports, or the prediction differs from the timetable', async () => {
    const city = await line();
    assert.equal(await departureWords(city, '08:06', [bus('08:06', [800, 0])]), 'live, on time');
    assert.equal(await departureWords(city, '08:06', otherBus('08:06'), '08:29'), 'live, 4 min late');
  });
});

describe('a bus that has not started its trip', () => {
  const atFirstStop = (clock: string) => [bus(clock, [100, 0])];

  test('waits at the first stop from after the start time to halfway through the trip', async () => {
    const city = await line();
    assert.equal(await departureNotice(city, '07:59', atFirstStop('07:59')), null);
    assert.equal(await departureNotice(city, '08:05', atFirstStop('08:05')), null);
    assert.equal(await departureNotice(city, '08:06', atFirstStop('08:05')), null);
    assert.deepEqual(await departureNotice(city, '08:05:01', atFirstStop('08:05:01')), { state: 'waiting_to_start' });
    assert.deepEqual(await departureNotice(city, '08:15', atFirstStop('08:15')), { state: 'waiting_to_start' });
    assert.equal(await departureNotice(city, '08:15:01', atFirstStop('08:15')), null);
  });

  test('a bus more than 250 m from the first stop is not waiting there', async () => {
    assert.equal(await departureNotice(await line(), '08:07', [bus('08:07', [300, 0])]), null);
  });

  test('no bus reports the trip from 2 minutes after its start until it ends or 30 minutes pass', async () => {
    const city = await line();
    const other = (clock: string, trip: string) => [bus(clock, [3000, 500], trip)];
    assert.equal(await departureNotice(city, '08:06:59', other('08:06', 'trip1')), null);
    assert.deepEqual(await departureNotice(city, '08:07', other('08:07', 'trip1')), { state: 'no_bus_yet' });
    assert.deepEqual(await departureNotice(city, '08:24:59', other('08:24', 'trip1')), { state: 'no_bus_yet' });
    assert.equal(await departureNotice(city, '08:25', other('08:25', 'trip1')), null);
    assert.deepEqual(await departureNotice(city, '08:30', other('08:30', 'trip0'), 'trip1'), { state: 'no_bus_yet' });
    assert.equal(await departureNotice(city, '08:30:01', other('08:30', 'trip0'), 'trip1'), null);
  });

  test('says nothing when no bus of the agency reports at all, or the bus feed is down', async () => {
    const city = await line();
    assert.equal(await departureNotice(city, '08:10', []), null);
    const result = nextDepartures(
      { schedule: city.schedule, live: OFF, buses: OFF, alerts: OFF, now: instant('08:10') },
      nextDeparturesInput.parse({ ...city.stop('C'), limit: 1 }),
    );
    assert.equal(result.departures[0]?.bus_notice, null);
  });
});

describe('commute_advice', () => {
  async function ride(stoBuses: () => Promise<Uint8Array>, brief = false) {
    const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-notice-')), 'gtfs.sqlite');
    await importGtfs(
      [
        { agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) },
        { agency: 'sto', source: directorySource(join(FIXTURES, 'sto-gtfs')) },
      ],
      path,
    );
    const schedule = openSchedule(path)!;
    const clock = () => unix('08:23') * 1000;
    const ocTranspo = createLiveFeed(
      'key',
      async (kind) => (kind === 'trips' ? liveFeedBytes('08:23', []) : vehicleFeedBytes('08:23', [bus('08:22', [0, 0], 'other')])),
      clock,
    );
    const stoTrips = liveFeedBytes('08:23', [{ trip: 'wk-0800', calls: [{ sequence: 1, depart: '08:26' }, { sequence: 2, arrive: '08:41' }] }]);
    const sto = createStoLiveFeed(undefined, (file) => (file === 'trip' ? Promise.resolve(stoTrips) : stoBuses()), clock);
    const { result } = await commuteAdvice(
      {
        schedule,
        live: mergeLiveFeeds([ocTranspo, sto]),
        alerts: NO_SERVICE_ALERTS,
        traffic: createTrafficFeeds(async () => ({ events: [] })),
        now: Temporal.Instant.from('2027-03-09T08:23-05:00'),
      },
      commuteAdviceInput.parse({ from: { latitude: 45.419, longitude: -75.6965 }, to: { latitude: 45.4292, longitude: -75.7185 }, brief }),
    );
    schedule.close();
    const reply = commuteAdviceReply.parse(result);
    const leg = reply.options.flatMap((option) => option.legs).find((item) => item.kind === 'ride' && item.agency === 'sto');
    assert.ok(leg?.kind === 'ride', 'an STO ride is planned');
    return { reply, leg };
  }

  test('a ride whose bus has not shown up says so, but not when that agency’s bus feed is down', async (t) => {
    t.mock.method(console, 'error', () => {});
    const other = vehicleFeedBytes('08:23', [{ trip: 'other', route: '33', number: '9001', latitude: 45.5, longitude: -75.8, seen: '08:22' }]);
    const { reply, leg } = await ride(async () => other);
    assert.deepEqual(leg.bus_notice, { state: 'no_bus_yet' });
    assert.match(commuteAdviceText(reply), /STO Route 15 .* \(no bus reporting yet\)/);
    const down = await ride(() => Promise.reject(new Error('HTTP 503')));
    assert.equal(down.leg.bus_notice, null);
  });

  test('brief leaves out a null bus_notice and keeps one that says something', async (t) => {
    t.mock.method(console, 'error', () => {});
    const other = vehicleFeedBytes('08:23', [{ trip: 'other', route: '33', number: '9001', latitude: 45.5, longitude: -75.8, seen: '08:22' }]);
    assert.deepEqual((await ride(async () => other, true)).leg.bus_notice, { state: 'no_bus_yet' });
    assert.ok(!('bus_notice' in (await ride(() => Promise.reject(new Error('HTTP 503')), true)).leg));
  });
});
