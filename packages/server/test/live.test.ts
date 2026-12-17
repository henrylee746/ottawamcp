import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceOutput, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { nextDepartures, nextDeparturesInput, nextDeparturesOutput, nextDeparturesText } from '../src/tools/next-departures.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { liveFeedBytes, unix, type Update } from './live-feed-bytes.ts';
import { type Spot, tinyCity, type TinyCity } from './tiny-city.ts';

const NOW = '07:55';
const instant = (clock: string) => Temporal.Instant.fromEpochMilliseconds(unix(clock) * 1000);
const feed = (updates: readonly Update[], madeAt = NOW) => createLiveFeed('key', async () => liveFeedBytes(madeAt, updates), () => unix(NOW) * 1000);
const far = (km: number): Spot => [km * 1000, 0];

async function board(city: TinyCity, stop: string, updates: readonly Update[], input: Record<string, unknown> = {}, now = NOW) {
  const live = await feed(updates).read();
  const result = nextDepartures({ schedule: city.schedule, live, now: instant(now) }, nextDeparturesInput.parse({ ...city.stop(stop), ...input }));
  return nextDeparturesOutput.parse(result);
}
/** "08:04 (08:00) predicted" per departure. */
const rows = ({ departures }: Awaited<ReturnType<typeof board>>) =>
  departures.map((row) => `${row.departure_time.slice(11, 16)} (${row.scheduled_time.slice(11, 16)}) ${row.status}`);

async function advise(city: TinyCity, updates: readonly Update[], input: Record<string, unknown>) {
  const { result } = await commuteAdvice(
    { schedule: city.schedule, live: feed(updates), traffic: createTrafficFeeds(async () => ({ events: [] })), now: instant(NOW) },
    commuteAdviceInput.parse(input),
  );
  return commuteAdviceOutput.parse(result);
}
/** "A 08:04 - B 08:14" per ride. */
const rides = ({ options }: Awaited<ReturnType<typeof advise>>) =>
  options.map(({ legs }) =>
    legs.flatMap((leg) => (leg.kind === 'ride' ? [`${leg.from.name} ${leg.depart.slice(11, 16)} - ${leg.to.name} ${leg.arrive.slice(11, 16)}`] : [])).join(', '),
  );

const line = () =>
  tinyCity({
    stops: { A: far(0), B: far(3), C: far(6) },
    trips: [
      { route: '7', calls: ['A 07:50', 'B 08:00', 'C 08:10'] },
      { route: '7', calls: ['A 08:05', 'B 08:15', 'C 08:25'] },
      { route: '7', calls: ['A 08:20', 'B 08:30', 'C 08:40'] },
    ],
  });

describe('next_departures with live data', () => {
  test('shows the predicted time next to the scheduled one, and leaves the rest scheduled', async () => {
    const result = await board(await line(), 'B', [{ trip: 'trip0', calls: [{ sequence: 1, arrive: '08:04' }] }], { limit: 3 });
    assert.deepEqual(rows(result), ['08:04 (08:00) predicted', '08:15 (08:15) scheduled', '08:30 (08:30) scheduled']);
    assert.equal(result.departures[0]?.minutes_away, 9);
    assert.deepEqual(result.live_check, { status: 'checked', as_of: '2027-03-09T07:55:00-05:00' });
    assert.match(nextDeparturesText(result), /Route 7 to 7 headsign: 08:04 \(9 min, live, 4 min late\)/);
  });

  test('a bus due before now is still coming when it is late, and one that left early is gone', async () => {
    const city = await line();
    const late = [{ trip: 'trip0', calls: [{ sequence: 1, arrive: '08:09' }] }];
    assert.deepEqual(rows(await board(city, 'B', late, { limit: 1 }, '08:05')), ['08:09 (08:00) predicted']);
    const early = [{ trip: 'trip0', calls: [{ sequence: 1, arrive: '07:57' }] }];
    assert.deepEqual(rows(await board(city, 'B', early, { limit: 1 }, '07:58')), ['08:15 (08:15) scheduled']);
  });

  test('a bus under way that runs early has left the stops the feed no longer lists', async () => {
    // At 07:55 the bus due at B at 08:00 is already past it.
    const updates = [{ trip: 'trip0', calls: [{ sequence: 2, arrive: '08:04' }] }];
    const city = await line();
    assert.deepEqual(rows(await board(city, 'B', updates, { limit: 1 }, '07:56')), ['08:15 (08:15) scheduled']);
    assert.deepEqual(rows(await board(city, 'C', updates, { limit: 1 }, '07:56')), ['08:04 (08:10) predicted']);
  });

  test('a bus waiting to start its trip is not early, whatever the feed says', async () => {
    const updates = [{ trip: 'trip1', calls: [{ sequence: 1, arrive: '08:06' }, { sequence: 2, arrive: '08:16' }] }];
    const city = await line();
    assert.deepEqual(rows(await board(city, 'A', updates, { limit: 1 })), ['08:05 (08:05) predicted']);
    assert.deepEqual(rides(await advise(city, updates, { from: city.stop('A'), to: city.stop('C'), limit: 1 })), ['A 08:05 - C 08:25']);
  });

  test('sorts by the time a bus is really expected', async () => {
    const result = await board(await line(), 'B', [{ trip: 'trip0', calls: [{ sequence: 1, arrive: '08:20' }] }], { limit: 2 });
    assert.deepEqual(rows(result), ['08:15 (08:15) scheduled', '08:20 (08:00) predicted']);
  });

  test('lists cancelled departures on top of the limit', async () => {
    const result = await board(await line(), 'B', [{ trip: 'trip0', cancelled: true }], { limit: 1 });
    assert.deepEqual(rows(result), ['08:00 (08:00) cancelled', '08:15 (08:15) scheduled']);
    assert.match(nextDeparturesText(result), /08:00 CANCELLED/);
  });

  test('a stop the bus will skip counts as cancelled there only', async () => {
    const updates = [{ trip: 'trip0', calls: [{ sequence: 1, skipped: true }, { sequence: 2, arrive: '08:11' }] }];
    const city = await line();
    assert.equal(rows(await board(city, 'B', updates))[0], '08:00 (08:00) cancelled');
    assert.deepEqual(rides(await advise(city, updates, { from: city.stop('B'), to: city.stop('C'), limit: 1 })), ['B 08:15 - C 08:25']);
  });

  test('a bus stays as late after the last prediction as it was there', async () => {
    const result = await board(await line(), 'B', [{ trip: 'trip1', calls: [{ sequence: 0, depart: '08:11' }] }], { limit: 3 });
    assert.deepEqual(rows(result), ['08:00 (08:00) scheduled', '08:21 (08:15) predicted', '08:30 (08:30) scheduled']);
  });

  test('an update for the same trip on another day changes nothing', async () => {
    const result = await board(await line(), 'B', [{ trip: 'trip0', date: '20270310', cancelled: true }], { limit: 1 });
    assert.deepEqual(rows(result), ['08:00 (08:00) scheduled']);
  });
});

describe('commute_advice with live data', () => {
  test('plans with predicted times and says how late the bus is', async () => {
    const city = await line();
    const updates = [{ trip: 'trip0', calls: [{ sequence: 0, depart: '07:57' }, { sequence: 1, arrive: '08:06' }] }];
    const result = await advise(city, updates, { from: city.stop('A'), to: city.stop('B'), limit: 1 });
    // It was due at 07:50, before now, so the timetable alone would have missed it.
    assert.deepEqual(rides(result), ['A 07:57 - B 08:06']);
    const leg = result.options[0]?.legs[0];
    assert.ok(leg?.kind === 'ride');
    assert.deepEqual([leg.status, leg.scheduled_depart.slice(11, 16), leg.scheduled_arrive.slice(11, 16)], ['predicted', '07:50', '08:00']);
    assert.match(commuteAdviceText(result), /off at B 08:06 \(live, 7 min late\)/);
  });

  test('leaves cancelled trips out', async () => {
    const city = await line();
    const result = await advise(city, [{ trip: 'trip1', cancelled: true }], { from: city.stop('A'), to: city.stop('B'), limit: 1 });
    assert.deepEqual(rides(result), ['A 08:20 - B 08:30']);
  });

  test('drops a connection that the first bus is too late for, and takes one that waits long enough', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3), C: far(6) },
      trips: [
        { route: '7', calls: ['A 08:00', 'B 08:10'] },
        { route: '8', calls: ['B 08:15', 'C 08:25'] },
        { route: '8', calls: ['B 08:45', 'C 08:55'] },
      ],
    });
    const trip = { from: city.stop('A'), to: city.stop('C') };
    const late = { trip: 'trip0', calls: [{ sequence: 0, depart: '08:06' }, { sequence: 1, arrive: '08:16' }] };
    assert.deepEqual(rides(await advise(city, [], trip)), ['A 08:00 - B 08:10, B 08:15 - C 08:25']);
    assert.deepEqual(rides(await advise(city, [late], trip)), ['A 08:06 - B 08:16, B 08:45 - C 08:55']);
    const alsoLate = { trip: 'trip1', calls: [{ sequence: 0, depart: '08:20' }] };
    assert.deepEqual(rides(await advise(city, [late, alsoLate], trip)), ['A 08:06 - B 08:16, B 08:20 - C 08:30']);
  });

  test('a late bus overtaken by the next one does not hide it', async () => {
    const city = await line();
    const updates = [{ trip: 'trip0', calls: [{ sequence: 0, depart: '08:10' }, { sequence: 1, arrive: '08:22' }] }];
    const result = await advise(city, updates, { from: city.stop('A'), to: city.stop('B'), limit: 1 });
    assert.deepEqual(rides(result), ['A 08:05 - B 08:15']);
  });
});

describe('the live feed', () => {
  const quiet = (t: { mock: { method(object: object, name: string, run: () => void): unknown } }) => t.mock.method(console, 'error', () => {});

  test('answers come from the timetable, and say so, when the feed is down, old or has no key', async (t) => {
    quiet(t);
    const city = await line();
    const clock = () => unix(NOW) * 1000;
    const down = createLiveFeed('key', () => Promise.reject(new Error('HTTP 500 for key secret')), clock);
    const garbage = createLiveFeed('key', async () => Uint8Array.from([7, 7, 7]), clock);
    const old = createLiveFeed('key', async () => liveFeedBytes('07:40', [{ trip: 'trip0', cancelled: true }]), clock);
    for (const broken of [down, garbage, old, createLiveFeed(undefined)]) {
      const live = await broken.read();
      assert.equal(live.status, 'unavailable');
      assert.ok(!JSON.stringify(live).includes('secret'));
      const result = nextDepartures({ schedule: city.schedule, live, now: instant(NOW) }, nextDeparturesInput.parse({ ...city.stop('B'), limit: 1 }));
      assert.deepEqual(rows(result), ['08:00 (08:00) scheduled']);
      assert.match(result.note, /not live/);
    }
  });

  test('is fetched once for many requests, and again after 30 seconds, also when it fails', async (t) => {
    quiet(t);
    let now = unix(NOW) * 1000;
    let fetches = 0;
    const live = createLiveFeed(
      'key',
      async () => {
        fetches++;
        throw new Error('down');
      },
      () => now,
    );
    await Promise.all([live.read(), live.read(), live.read()]);
    assert.equal(fetches, 1);
    now += 30_000;
    await live.read();
    assert.equal(fetches, 2);
  });
});
