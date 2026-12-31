import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createLiveFeed, mergeLiveFeeds } from '../src/live/live-feed.ts';
import { predict } from '../src/live/predict.ts';
import { readTripDescriptor } from '../src/live/feed-message.ts';
import { type ExtraTrip, readTripUpdates } from '../src/live/trip-updates.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceOutput, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { liveBuses, liveBusesInput, liveBusesOutput, liveBusesText, liveBusMeta } from '../src/tools/live-buses.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { routeSchedule, routeScheduleInput } from '../src/tools/route-schedule.ts';
import { nextDepartures, nextDeparturesInput, nextDeparturesOutput, nextDeparturesText } from '../src/tools/next-departures.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { liveFeedBytes, unix, vehicleFeedBytes, type Update } from './live-feed-bytes.ts';
import { place, type Spot, tinyCity, type TinyCity } from './tiny-city.ts';

const NOW = '07:55';
const instant = (clock: string) => Temporal.Instant.fromEpochMilliseconds(unix(clock) * 1000);
const feed = (updates: readonly Update[], madeAt = NOW) => createLiveFeed('key', async () => liveFeedBytes(madeAt, updates), () => unix(NOW) * 1000);
const far = (km: number): Spot => [km * 1000, 0];
const OFF = { status: 'unavailable', reason: 'off' } as const;

type Bus = Parameters<typeof vehicleFeedBytes>[1][number];
const vehicles = (buses: readonly Bus[]) => createLiveFeed('key', async () => vehicleFeedBytes(NOW, buses), () => unix(NOW) * 1000).buses();

async function board(city: TinyCity, stop: string, updates: readonly Update[], input: Record<string, unknown> = {}, now = NOW, buses: readonly Bus[] = []) {
  const live = await feed(updates).trips();
  const query = nextDeparturesInput.parse({ ...city.stop(stop), ...input });
  const result = nextDepartures({ schedule: city.schedule, live, buses: await vehicles(buses), alerts: OFF, now: instant(now) }, query);
  return nextDeparturesOutput.parse(result);
}
/** "08:04 (08:00) predicted" per departure, and "08:07 extra 9" for an extra trip on route 9. */
const rows = ({ departures }: Awaited<ReturnType<typeof board>>) =>
  departures.map((row) =>
    row.scheduled_time === null
      ? `${row.departure_time.slice(11, 16)} ${row.status} ${row.route}`
      : `${row.departure_time.slice(11, 16)} (${row.scheduled_time.slice(11, 16)}) ${row.status}`,
  );

async function advise(city: TinyCity, updates: readonly Update[], input: Record<string, unknown>) {
  const { result } = await commuteAdvice(
    { schedule: city.schedule, live: feed(updates), alerts: NO_SERVICE_ALERTS, traffic: createTrafficFeeds(async () => ({ events: [] })), now: instant(NOW) },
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

  const extraBus = { trip: '-120', route: '9', number: '4608', ...place([3000, 0]), seen: '07:54' };

  test('lists an extra bus at the stops still ahead of it, with the trip_id that finds its bus', async () => {
    const city = await line();
    const extra = { trip: '-120', extra: { route: '9' }, calls: [{ stop: 'B', arrive: '08:07' }, { stop: 'C', depart: '08:17' }] };
    const result = await board(city, 'B', [extra], { limit: 3 }, NOW, [extraBus]);
    assert.deepEqual(rows(result), ['08:00 (08:00) scheduled', '08:07 extra 9', '08:15 (08:15) scheduled']);
    const row = result.departures[1]!;
    assert.deepEqual([row.headsign, row.mode, row.minutes_away, row.trip_id], ['C', 'bus', 12, '20270309:-120']);
    assert.match(nextDeparturesText(result), /Route 9 to C: 08:07 \(12 min, live, not in the timetable\)/);

    const live = await vehicles([extraBus]);
    const bus = liveBuses({ schedule: city.schedule, live }, liveBusesInput.parse({ trip_ids: [row.trip_id] })).buses[0];
    assert.deepEqual([bus?.bus_number, bus?.near_stop, bus?.headsign], ['4608', 'B', null]);
  });

  test('leaves out an extra trip that no bus is running, as the feed adds copies of scheduled trips', async () => {
    const city = await line();
    const extra = { trip: '-120', extra: { route: '7' }, calls: [{ stop: 'B', arrive: '08:00' }] };
    const quiet = { ...extraBus, seen: '07:45' };
    const other = { ...extraBus, trip: 'trip0', route: '7' };
    for (const buses of [[], [quiet], [other]]) assert.deepEqual(rows(await board(city, 'B', [extra], { limit: 1 }, NOW, buses)), ['08:00 (08:00) scheduled']);
  });

  test('leaves out an extra bus that has passed the stop, goes elsewhere or runs another route', async () => {
    const city = await line();
    const extra = { trip: '-120', extra: { route: '9' }, calls: [{ stop: 'B', arrive: '07:50' }, { stop: 'C', arrive: '08:01' }] };
    const at = (stop: string, input: object) => board(city, stop, [extra], { limit: 1, ...input }, NOW, [extraBus]).then(rows);
    assert.deepEqual(await at('B', {}), ['08:00 (08:00) scheduled']);
    assert.deepEqual(await at('A', {}), ['08:05 (08:05) scheduled']);
    assert.deepEqual(await at('C', {}), ['08:01 extra 9']);
    assert.deepEqual(await at('C', { route: '7' }), ['08:10 (08:10) scheduled']);
  });

  test('an extra bus is not planned on, as its other stops are unknown', async () => {
    const city = await line();
    const extra = { trip: '-120', extra: { route: '7' }, calls: [{ stop: 'A', depart: '07:58' }, { stop: 'C', arrive: '08:06' }] };
    const result = await advise(city, [extra], { from: city.stop('A'), to: city.stop('C'), limit: 1 });
    assert.deepEqual(rides(result), ['A 08:05 - C 08:25']);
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

describe('live_buses', () => {
  const buses = [
    { trip: 'trip0', route: '7', number: '4606', ...place([3010, 20]), bearing: 90, seen: '07:54' },
    { trip: 'trip1', route: '7', number: '4607', ...place([1500, 0]), seen: '07:54' },
    { trip: '-120', route: '9', number: '4608', ...place([0, 0]), seen: '07:54' },
    { trip: 'trip2', route: '7', number: '4609', ...place([0, 0]), seen: '07:45' },
  ];
  const where = async (city: TinyCity, input: object) => {
    return liveBusesOutput.parse(liveBuses({ schedule: city.schedule, live: await vehicles(buses) }, liveBusesInput.parse(input)));
  };

  test('finds the bus of a departure and of a ride by their trip_id', async () => {
    const city = await line();
    const departure = (await board(city, 'C', [], { limit: 1 })).departures[0]!;
    const result = await where(city, { trip_ids: [departure.trip_id] });
    const { latitude, longitude } = place([3010, 20]);
    const [bus] = result.buses;
    assert.ok(bus && result.total === 1);
    assert.ok(Math.abs(bus.latitude - latitude) < 2e-5 && Math.abs(bus.longitude - longitude) < 2e-5);
    assert.deepEqual(
      [bus.bus_number, bus.route, bus.headsign, bus.bearing, bus.near_stop, bus.seen_at],
      ['4606', '7', '7 headsign', 90, 'B', '2027-03-09T07:54:00-05:00'],
    );
    assert.match(liveBusesText(result), /Route 7 to 7 headsign, bus 4606: near B .* at 07:54:00/);

    const ride = (await advise(city, [], { from: city.stop('A'), to: city.stop('C'), limit: 1 })).options[0]?.legs[0];
    assert.ok(ride?.kind === 'ride');
    assert.deepEqual((await where(city, { trip_ids: [ride.trip_id] })).buses.map((found) => found.bus_number), ['4607']);
  });

  test('the same trip tomorrow has no bus yet', async () => {
    const city = await line();
    const tomorrow = (await board(city, 'C', [], { limit: 1, at: '2027-03-10T07:55' })).departures[0]!;
    const result = await where(city, { trip_ids: [tomorrow.trip_id] });
    assert.deepEqual([result.live_check.status, result.total], ['checked', 0]);
    assert.match(liveBusesText(result), /No matching bus/);
  });

  test('lists a route or everything, with extra trips and without buses that stopped reporting', async () => {
    const city = await line();
    assert.deepEqual((await where(city, { route: '7' })).buses.map((bus) => [bus.bus_number, bus.near_stop]), [['4606', 'B'], ['4607', null]]);
    const one = await where(city, { limit: 1 });
    assert.deepEqual([one.total, one.buses.length], [3, 1]);
    assert.match(liveBusesText(one), /2 more not shown/);
    assert.deepEqual((await where(city, { route: '9' })).buses.map((bus) => bus.headsign), [null]);
    assert.deepEqual((await where(city, { route: 'Route 7' })).buses.map((bus) => bus.bus_number), ['4606', '4607']);
  });

  test('says so when positions are not available', async () => {
    const result = liveBuses({ schedule: (await line()).schedule, live: await createLiveFeed(undefined).buses() }, liveBusesInput.parse({}));
    assert.deepEqual([result.live_check.status, result.buses], ['unavailable', []]);
    assert.match(liveBusesText(result), /not available/);
    assert.match(liveBusesText(result, 'fr'), /^La position des bus n’est pas disponible/);
  });

  test('writes the reply in French when asked', async () => {
    const city = await line();
    const [first, , more] = liveBusesText(await where(city, { route: '7', limit: 2 }), 'fr').split('\n');
    assert.match(first ?? '', /^Ligne 7 vers 7 headsign, bus 4606 : près de B \(.*\) à 07:54:00/);
    assert.equal(more, undefined);
    const one = liveBusesText(await where(city, { limit: 1 }), 'fr');
    assert.match(one, /Autres bus non affichés : 2\./);
    assert.match(liveBusesText(await where(city, { route: '404' }), 'fr'), /^Aucun bus correspondant/);
  });
});

describe('a live trip that has the id of a timetable trip on another route', () => {
  const stray = { trip: 'trip0', route: '8', number: '4610', ...place(far(0)), seen: '07:54' };
  const busesOf = async (city: TinyCity, input: object, extras: ExtraTrip[] = []) =>
    liveBusesOutput.parse(liveBuses({ schedule: city.schedule, live: await vehicles([stray]), extras }, liveBusesInput.parse(input))).buses;

  test('gives its bus no destination, direction or notice of that trip', async () => {
    const city = await line();
    const live = await vehicles([stray]);
    assert.deepEqual((await busesOf(city, {})).map((bus) => [bus.route, bus.headsign, bus.bus_notice]), [['8', null, null]]);
    const meta = liveBusMeta({ schedule: city.schedule, live, trips: OFF }, liveBusesInput.parse({ route: '8' }));
    assert.deepEqual(meta['ottawamcp/bus_directions'], {});
  });

  test('its bus is found by its own trip_id, not by that of the timetable trip', async () => {
    const city = await line();
    const [departure] = (await board(city, 'C', [], { limit: 1 })).departures;
    assert.deepEqual(await busesOf(city, { trip_ids: [departure!.trip_id] }), []);
    const [bus] = await busesOf(city, { route: '8' });
    assert.deepEqual(await busesOf(city, { trip_ids: [bus!.trip_id] }), [bus]);
  });

  test('changes no departure of that trip, and one with that route or no route does', async () => {
    const city = await line();
    const first = async (update: Omit<Update, 'trip'>) => rows(await board(city, 'C', [{ trip: 'trip0', ...update }], { limit: 1 }))[0];
    const late = { calls: [{ sequence: 1, arrive: '08:04' }] };
    assert.equal(await first({ ...late, route: '8' }), '08:10 (08:10) scheduled');
    assert.equal(await first({ cancelled: true, route: '8' }), '08:10 (08:10) scheduled');
    for (const route of ['7', '']) {
      assert.equal(await first({ ...late, route }), '08:14 (08:10) predicted');
      assert.equal(await first({ cancelled: true, route }), '08:10 (08:10) cancelled');
    }
  });

  test('its bus gives that trip no notice', async () => {
    const city = await line();
    const notice = async (route: string) => (await board(city, 'C', [], { limit: 1 }, NOW, [{ ...stray, route }])).departures[0]?.bus_notice;
    assert.deepEqual(await notice('7'), { state: 'waiting_to_start' });
    assert.deepEqual(await notice('8'), { state: 'no_bus_yet' });
  });

  test('changes no planned ride on that trip', async () => {
    const city = await line();
    const trip = { from: city.stop('A'), to: city.stop('B'), limit: 1 };
    const update = { trip: 'trip1', calls: [{ sequence: 0, depart: '08:09' }] };
    assert.deepEqual(rides(await advise(city, [{ ...update, route: '7' }], trip)), ['A 08:09 - B 08:19']);
    assert.deepEqual(rides(await advise(city, [{ ...update, route: '8' }], trip)), ['A 08:05 - B 08:15']);
    assert.deepEqual(rides(await advise(city, [{ trip: 'trip1', route: '8', cancelled: true }], trip)), ['A 08:05 - B 08:15']);
  });

  test('keeps its own destination and bus when it is an extra trip', async () => {
    const city = await line();
    const update: Update = { trip: 'trip0', extra: { route: '8' }, calls: [{ stop: 'B', arrive: '08:01' }, { stop: 'A', arrive: '08:07' }] };
    const extra = (await board(city, 'B', [update], {}, NOW, [stray])).departures.find(({ status }) => status === 'extra');
    const live = await feed([update]).trips();
    const found = await busesOf(city, { trip_ids: [extra!.trip_id] }, live.status === 'checked' ? [...live.feed.extras] : []);
    assert.deepEqual([extra!.headsign, found.map((bus) => [bus.bus_number, bus.headsign])], ['A', [['4610', 'A']]]);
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
      const live = await broken.trips();
      assert.equal(live.status, 'unavailable');
      assert.ok(!JSON.stringify(live).includes('secret'));
      const result = nextDepartures(
        { schedule: city.schedule, live, buses: await vehicles([]), alerts: OFF, now: instant(NOW) },
        nextDeparturesInput.parse({ ...city.stop('B'), limit: 1 }),
      );
      assert.deepEqual(rows(result), ['08:00 (08:00) scheduled']);
      assert.match(result.note, /not live/);
    }
  });

  test('says why the feed did not answer when the cause holds no secret', async (t) => {
    quiet(t);
    const reason = async (load: () => Promise<Uint8Array>) => {
      const live = await createLiveFeed('key', load, () => unix(NOW) * 1000).trips();
      return live.status === 'unavailable' ? live.reason : live.status;
    };
    assert.equal(await reason(() => Promise.reject(new Error('HTTP 400'))), 'OC Transpo’s live feed did not answer: HTTP 400.');
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    assert.equal(await reason(() => Promise.reject(timeout)), 'OC Transpo’s live feed did not answer: timed out.');
    assert.equal(await reason(async () => Uint8Array.from([7, 7, 7])), 'OC Transpo’s live feed did not answer: Unknown protobuf wire type 7.');
    assert.equal(await reason(() => Promise.reject(new Error('HTTP 500 for key secret'))), 'OC Transpo’s live feed did not answer.');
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
    await Promise.all([live.trips(), live.trips(), live.trips()]);
    assert.equal(fetches, 1);
    now += 30_000;
    await live.trips();
    assert.equal(fetches, 2);
  });

  test('matches return visit on loop routes without overwriting earlier stop when stop_sequence is omitted', () => {
    const bytes = liveFeedBytes('08:15', [{ trip: 'loop1', calls: [{ stop: 'A', arrive: '08:42' }] }]);
    const parsed = readTripUpdates(bytes);
    const update = parsed.byDate.get(20270309)?.get('loop1');
    assert.ok(update?.kind === 'running');
    const predicted = predict(
      {
        sequence: [0, 1, 2],
        stopId: ['A', 'B', 'A'],
        arrive: [unix('08:00'), unix('08:20'), unix('08:40')],
        depart: [unix('08:00'), unix('08:20'), unix('08:40')],
      },
      update,
      unix('08:15'),
    );
    assert.ok(predicted);
    assert.equal(predicted.arrive[0], unix('08:00'));
    assert.equal(predicted.arrive[1], unix('08:15'));
    assert.equal(predicted.arrive[2], unix('08:42'));
  });

  test('skipped stop carrying a timestamp does not anchor predictions', () => {
    const predicted = predict(
      {
        sequence: [0, 1, 2],
        arrive: [unix('08:00'), unix('08:10'), unix('08:20')],
        depart: [unix('08:00'), unix('08:10'), unix('08:20')],
      },
      {
        kind: 'running',
        calls: new Map([
          [0, { arrive: unix('08:30'), depart: unix('08:30'), skipped: true }],
          [2, { arrive: unix('08:22'), depart: unix('08:22'), skipped: false }],
        ]),
      },
      unix('08:05'),
    );
    assert.ok(predicted);
    assert.deepEqual(predicted.skipped, [0]);
    assert.equal(predicted.arrive[1], unix('08:05'));
    assert.equal(predicted.arrive[2], unix('08:22'));
  });

  test('malformed non-numeric start_date leaves date as 0 instead of NaN', () => {
    const text = Buffer.from('2027-03-09');
    const descriptor = Uint8Array.from([(1 << 3) | 2, 1, 65, (3 << 3) | 2, text.length, ...text]);
    assert.equal(readTripDescriptor(descriptor).date, 0);
  });

  test('mergeLiveFeeds preserves per-agency timestamps so an older feed does not extend another agency freshness window', async () => {
    const city = await line();
    const freshAt = unix('08:00');
    const staleFeedAt = unix('07:56');
    const busSeenAt = unix('07:53'); // 7 min older than freshAt (> 5 min), 3 min older than staleFeedAt.
    const fresh = {
      trips: async () => ({ status: 'checked' as const, feed: { at: freshAt, byDate: new Map(), extras: [] } }),
      buses: async () => ({
        status: 'checked' as const,
        feed: {
          at: freshAt,
          buses: [{ trip: { liveId: 'trip0', date: 20270309, route: '7', relationship: 0 }, number: '100', location: { lat: 45.4, lon: -75.7 }, bearing: 0, seenAt: busSeenAt }],
        },
      }),
    };
    const stale = {
      trips: async () => ({ status: 'checked' as const, feed: { at: staleFeedAt, byDate: new Map(), extras: [] } }),
      buses: async () => ({ status: 'checked' as const, feed: { at: staleFeedAt, buses: [] } }),
    };
    const merged = await mergeLiveFeeds([fresh, stale]).buses();
    const result = liveBuses({ schedule: city.schedule, live: merged }, liveBusesInput.parse({}));
    assert.equal(result.total, 0);
  });

  test('mergeLiveFeeds gives the same trips until one agency has a new reading', async () => {
    const reading = (at: number) => ({ status: 'checked' as const, feed: { at, byDate: new Map(), extras: [] } });
    const buses = async () => ({ status: 'unavailable' as const, reason: 'not used' });
    let ocTranspo = reading(200);
    const sto = reading(100);
    const merged = mergeLiveFeeds([{ trips: async () => ocTranspo, buses }, { trips: async () => sto, buses }]);
    const tripsOf = async () => {
      const trips = await merged.trips();
      assert.equal(trips.status, 'checked');
      return trips.status === 'checked' ? trips.feed : null;
    };
    const first = await tripsOf();
    assert.equal(first?.at, 100);
    assert.equal(await tripsOf(), first);
    ocTranspo = reading(50);
    assert.equal((await tripsOf())?.at, 50);
  });
});

describe('the directions live_buses gives a map', () => {
  // Three versions of route 7 show the same destination, and route 8 is another route over the same stops.
  const forked = () =>
    tinyCity({
      stops: { A: far(0), B: far(3), C: far(6), D: [0, 3000] },
      trips: [
        { route: '7', calls: ['A 07:50', 'B 08:00', 'C 08:10'] },
        { route: '7', calls: ['B 08:05', 'C 08:15'] },
        { route: '7', calls: ['D 08:05', 'C 08:25'] },
        { route: '8', calls: ['A 09:00', 'C 09:10'] },
        // The first version again, along another road, so the timetable holds its stops as a second pattern.
        { route: '7', calls: ['A 10:00', 'B 10:10', 'C 10:20'], along: [far(0), [1000, 500], far(6)] },
      ],
    });
  const at = async (trips: string[]) =>
    vehicles(trips.map((trip, i) => ({ trip, route: '7', number: String(4600 + i), ...place(far(1)), seen: '07:54' })));
  const extra = (id: string, stops: string[]) => ({
    trip: { liveId: id, date: 20270309, route: '7', relationship: 8 },
    calls: stops.map((stop, i) => ({ stop, at: unix(`08:${10 + i}`) })),
  });
  const starts = (meta: ReturnType<typeof liveBusMeta>) =>
    Object.fromEntries(
      Object.entries(meta['ottawamcp/bus_directions']).map(([trip, found]) => [trip.split(':')[1], found.map(({ from, to }) => `${from.name}-${to.name}`).sort()]),
    );

  const metaOf = (schedule: Schedule, live: Awaited<ReturnType<typeof at>>, input: object, extras: ReturnType<typeof extra>[] = []) =>
    liveBusMeta({ schedule, live, trips: { status: 'checked', feed: { at: unix('07:55'), byDate: new Map(), extras } } }, liveBusesInput.parse(input));

  test('are the ones route_schedule lists, so two versions with one destination stay apart', async () => {
    const city = await forked();
    const live = await at(['trip0', 'trip1', 'trip2']);
    const meta = metaOf(city.schedule, live, { route: '7' });
    assert.deepEqual(starts(meta), { trip0: ['A-C'], trip1: ['B-C'], trip2: ['D-C'] });

    const day = routeSchedule({ schedule: city.schedule, now: Temporal.Instant.from('2027-03-09T12:55:00Z') }, routeScheduleInput.parse({ route: '7' }));
    const listed = day.result.directions.map(({ headsign, from, to }) => JSON.stringify({ headsign, from, to }));
    for (const [direction] of Object.values(meta['ottawamcp/bus_directions'])) assert.ok(listed.includes(JSON.stringify(direction)));
  });

  test('put an extra trip on each version that calls at its stops in order', async () => {
    const city = await forked();
    const extras = [extra('tail', ['B', 'C']), extra('short', ['A', 'B']), extra('backwards', ['C', 'A']), extra('empty', [])];
    const live = await at(['tail', 'short', 'backwards', 'empty', 'unlisted']);
    const meta = metaOf(city.schedule, live, { route: '7' }, extras);
    assert.deepEqual(starts(meta), { tail: ['A-C', 'B-C'], short: ['A-C'] });
  });

  test('are only sent for a route', async () => {
    const city = await forked();
    const meta = metaOf(city.schedule, await at(['trip0']), {});
    assert.deepEqual(meta['ottawamcp/bus_directions'], {});
  });
});
