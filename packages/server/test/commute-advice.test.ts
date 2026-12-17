import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import { createLiveFeed } from '../src/live/live-feed.ts';
import {
  commuteAdvice,
  commuteAdviceInput,
  commuteAdviceOutput,
  type CommuteAdviceResult,
  commuteAdviceText,
} from '../src/tools/commute-advice.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { place, type Spot, tinyCity, type TinyCity } from './tiny-city.ts';

const NOW = Temporal.Instant.from('2027-03-09T07:30-05:00'); // a Tuesday
const CITY_DOWN = createTrafficFeeds(async () => {
  throw new Error('ECONNREFUSED');
});

function cityReporting(...events: object[]) {
  return createTrafficFeeds(async () => ({ events }));
}

function eventAt(id: number, spot: Spot, window?: { start: string; end: string }) {
  const { latitude, longitude } = place(spot);
  return {
    id,
    eventType: 'CONSTRUCTION',
    status: 'ACTIVE',
    priority: 'HIGH',
    headline: `Event ${id}`,
    message: `Message ${id}`,
    lanes: 'right lane closed',
    schedule: window ? [{ startDateTime: window.start, endDateTime: window.end }] : [],
    geodata: { type: 'POINT', coordinates: `[${longitude}, ${latitude}]` },
    updated: '2027-03-09 07:00:00',
  };
}

async function advise(city: TinyCity, input: Record<string, unknown>, traffic = cityReporting()) {
  const { result } = await commuteAdvice({ schedule: city.schedule, live: createLiveFeed(undefined), traffic, now: NOW }, commuteAdviceInput.parse(input));
  return commuteAdviceOutput.parse(result);
}

/** "A 08:00 - B 08:10" per ride and "walk 260" per walk. Seconds show only when they are not zero. */
function itineraries(result: CommuteAdviceResult): string[] {
  const clock = (time: string) => time.slice(11, 19).replace(/:00$/, '');
  return result.options.map((option) =>
    option.legs
      .map((leg) =>
        leg.kind === 'walk' ? `walk ${leg.metres}` : `${leg.from.name} ${clock(leg.depart)} - ${leg.to.name} ${clock(leg.arrive)}`,
      )
      .join(', '),
  );
}

async function rejectsWith(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error) => error instanceof ToolError && error.code === code);
}

const far = (km: number): Spot => [km * 1000, 0];

describe('commute_advice trips', () => {
  test('a direct trip, with times, stops and labels', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10'] }],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B') });
    assert.deepEqual(result.options, [
      {
        leave_at: '2027-03-09T08:00:00-05:00',
        arrive_at: '2027-03-09T08:10:00-05:00',
        duration_minutes: 10,
        transfers: 0,
        walk_metres: 0,
        labels: ['earliest_arrival', 'latest_departure', 'fewest_transfers', 'no_road_events'],
        legs: [
          {
            kind: 'ride',
            route: '7',
            mode: 'bus',
            headsign: '7 headsign',
            trip_id: '20270309:trip0',
            from: { stop_code: '1001', name: 'A', platform: null },
            to: { stop_code: '1002', name: 'B', platform: null },
            status: 'scheduled',
            depart: '2027-03-09T08:00:00-05:00',
            arrive: '2027-03-09T08:10:00-05:00',
            scheduled_depart: '2027-03-09T08:00:00-05:00',
            scheduled_arrive: '2027-03-09T08:10:00-05:00',
            road_events: [],
          },
        ],
      },
    ]);
    assert.deepEqual(result.request, { kind: 'depart_at', time: '2027-03-09T07:30:00-05:00' });
    assert.match(commuteAdviceText(result), /08:00 Route 7 to 7 headsign from A, off at B 08:10/);
  });

  test('a trip that leaves hours later but arrives sooner is offered alongside the first one out', async () => {
    const city = await tinyCity({
      stops: { A: far(0), X: far(3), B: far(6) },
      trips: [
        { route: '7', calls: ['A 08:00', 'B 13:00'] },
        { route: '8', calls: ['A 11:30', 'X 11:40'] },
        { route: '9', calls: ['X 11:45', 'B 12:00'] },
      ],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B') });
    assert.deepEqual(itineraries(result), ['A 11:30 - X 11:40, X 11:45 - B 12:00', 'A 08:00 - B 13:00']);
    assert.deepEqual(result.options.map((option) => option.labels.includes('earliest_arrival')), [true, false]);
    assert.ok(!result.notes.some((note) => note.includes('No trip leaves')));
  });

  test('from a point, leaving early enough to walk to the stop', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10'] }],
    });
    // 590 m in a straight line counts as 767 m walked, which takes 640 s.
    const result = await advise(city, { from: place([-590, 0]), to: city.stop('B') });
    assert.deepEqual(itineraries(result), ['walk 767, A 08:00 - B 08:10']);
    assert.equal(result.options[0]?.leave_at, '2027-03-09T07:49:20-05:00');
    assert.equal(result.options[0]?.walk_metres, 767);
  });

  test('changes between stops a walk apart, when there is time for the walk', async () => {
    // B to C is 200 m, so 260 m walked in 217 s. The 08:13:36 is one second too early.
    const city = await tinyCity({
      stops: { A: far(0), B: far(3), C: [3000, 200], D: far(9) },
      trips: [
        { route: '1', calls: ['A 08:00', 'B 08:10'] },
        { route: '2', calls: ['C 08:13:36', 'D 08:20'] },
        { route: '3', calls: ['C 08:13:37', 'D 08:30'] },
      ],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('D') });
    assert.deepEqual(itineraries(result), ['A 08:00 - B 08:10, walk 260, C 08:13:37 - D 08:30']);
    assert.equal(result.options[0]?.transfers, 1);
  });

  test('a change needs two minutes even at the same stop', async () => {
    const connecting = (leaves: string) =>
      tinyCity({
        stops: { A: far(0), B: far(3), C: far(9) },
        trips: [
          { route: '1', calls: ['A 08:00', 'B 08:10'] },
          { route: '2', calls: [`B ${leaves}`, 'C 08:20'] },
          { route: '2', calls: ['B 08:40', 'C 08:50'] },
        ],
      });
    const tooTight = await connecting('08:11:59');
    assert.deepEqual(itineraries(await advise(tooTight, { from: tooTight.stop('A'), to: tooTight.stop('C') })), [
      'A 08:00 - B 08:10, B 08:40 - C 08:50',
    ]);
    const enough = await connecting('08:12');
    assert.deepEqual(itineraries(await advise(enough, { from: enough.stop('A'), to: enough.stop('C') })), [
      'A 08:00 - B 08:10, B 08:12 - C 08:20',
    ]);
  });

  test('riders can get off where boarding is not allowed, but not where getting off is not allowed', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3), C: far(6) },
      trips: [{ route: '1', calls: ['A 08:00', 'B 08:10 board only', 'C 08:20 alight only'] }],
    });
    assert.deepEqual(itineraries(await advise(city, { from: city.stop('A'), to: city.stop('C') })), ['A 08:00 - C 08:20']);
    assert.deepEqual(itineraries(await advise(city, { from: city.stop('B'), to: city.stop('C') })), ['B 08:10 - C 08:20']);
    assert.deepEqual((await advise(city, { from: city.stop('A'), to: city.stop('B') })).options, []);
  });

  test("after midnight, the previous service day's trips still run", async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [{ route: '1', service: 'tuesday', calls: ['A 24:30', 'B 24:40'] }],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B'), depart_at: '2027-03-10T00:15' });
    assert.equal(result.options[0]?.leave_at, '2027-03-10T00:30:00-05:00');
    const back = await advise(city, { from: city.stop('A'), to: city.stop('B'), arrive_by: '2027-03-10T01:00' });
    assert.equal(back.options[0]?.leave_at, '2027-03-10T00:30:00-05:00');
  });

  test('arrive_by lists the latest departure that still arrives in time first', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: ['08:00', '08:20', '08:40', '09:00'].map((leaves) => ({
        route: '1',
        calls: [`A ${leaves}`, `B ${leaves.replace(/\d$/, '9')}`],
      })),
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B'), arrive_by: '2027-03-09T08:49', limit: 2 });
    assert.deepEqual(itineraries(result), ['A 08:40 - B 08:49', 'A 08:20 - B 08:29']);
  });

  test('keeps the option with the fewest transfers even when several faster ones fill the limit', async () => {
    const faster = ['08:00', '08:10', '08:20'].flatMap((leaves) => {
      const minute = Number(leaves.slice(3));
      const at = (offset: number) => `08:${String(minute + offset).padStart(2, '0')}`;
      return [
        { route: '1', calls: [`A ${leaves}`, `B ${at(5)}`] },
        { route: '2', calls: [`B ${at(7)}`, `C ${at(12)}`] },
      ];
    });
    const city = await tinyCity({
      stops: { A: far(0), B: far(5), C: far(10) },
      trips: [...faster, { route: '9', calls: ['A 08:25', 'C 08:55'] }],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('C'), limit: 2 });
    assert.deepEqual(itineraries(result), ['A 08:00 - B 08:05, B 08:07 - C 08:12', 'A 08:25 - C 08:55']);
    assert.deepEqual(
      result.options.map((option) => option.labels),
      [
        ['earliest_arrival', 'no_road_events'],
        ['latest_departure', 'fewest_transfers', 'no_road_events'],
      ],
    );
  });

  test('a faster option does not hide one with fewer transfers that is still changing when the faster one arrives', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3), C: far(6), D: far(9), X: [0, 3000] },
      trips: [
        { route: '1', calls: ['A 08:05', 'B 08:10'] },
        { route: '2', calls: ['B 08:12', 'C 08:15'] },
        { route: '3', calls: ['C 08:20', 'D 08:25'] },
        { route: '4', calls: ['A 08:00', 'X 08:30'] },
        { route: '5', calls: ['X 08:35', 'D 08:45'] },
      ],
    });
    assert.deepEqual(itineraries(await advise(city, { from: city.stop('A'), to: city.stop('D') })), [
      'A 08:05 - B 08:10, B 08:12 - C 08:15, C 08:20 - D 08:25',
      'A 08:00 - X 08:30, X 08:35 - D 08:45',
    ]);
  });

  test('takes a later trip that overtakes an earlier one on the same stops', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3), C: far(6) },
      trips: [
        { route: '1', calls: ['A 08:00', 'B 08:50', 'C 09:00'] },
        { route: '1', calls: ['A 08:10', 'B 08:20', 'C 08:30'] },
      ],
    });
    assert.deepEqual(itineraries(await advise(city, { from: city.stop('A'), to: city.stop('C') })), ['A 08:10 - C 08:30']);
    assert.deepEqual(itineraries(await advise(city, { from: city.stop('B'), to: city.stop('C') })), [
      'B 08:20 - C 08:30',
      'B 08:50 - C 09:00',
    ]);
  });

  test('allows three transfers and no more', async () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F'];
    const city = await tinyCity({
      stops: Object.fromEntries(names.map((name, i) => [name, far(3 * i)])),
      trips: names.slice(1).map((name, i) => ({ route: `${i}`, calls: [`${names[i]} 08:${i}0`, `${name} 08:${i}5`] })),
    });
    assert.equal((await advise(city, { from: city.stop('A'), to: city.stop('E') })).options[0]?.transfers, 3);
    assert.deepEqual((await advise(city, { from: city.stop('A'), to: city.stop('F') })).options, []);
  });

  test('among equal times, picks the change with the least walking', async () => {
    // Getting off at B means walking 200 m to C. Staying on reaches C itself, still in time.
    const city = await tinyCity({
      stops: { A: far(0), B: far(3), C: far(3.2), D: far(9) },
      trips: [
        { route: '1', calls: ['A 08:00', 'B 08:10', 'C 08:12'] },
        { route: '2', calls: ['C 08:30', 'D 08:40'] },
      ],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('D') });
    assert.deepEqual(itineraries(result), ['A 08:00 - C 08:12, C 08:30 - D 08:40']);
  });

  test('uses stops without a stop code, reported as null', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      uncoded: ['B'],
      trips: [{ route: '1', calls: ['A 08:00', 'B 08:10'] }],
    });
    const result = await advise(city, { from: city.stop('A'), to: place([3000, 100]) });
    const [ride] = result.options[0]?.legs ?? [];
    assert.ok(ride?.kind === 'ride');
    assert.deepEqual(ride.to, { stop_code: null, name: 'B', platform: null });
  });

  test('close places also get a walk-only option, and rides slower than walking are left out', async () => {
    // 1 km straight is 1300 m walked, 1084 s.
    const city = await tinyCity({
      stops: { A: far(0), B: far(1) },
      trips: [
        { route: '1', calls: ['A 07:50', 'B 07:55'] },
        { route: '2', calls: ['A 08:00', 'B 08:20'] },
      ],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B') });
    assert.deepEqual(itineraries(result), ['walk 1300', 'A 07:50 - B 07:55']);
    assert.equal(result.options[0]?.arrive_at, '2027-03-09T07:48:04-05:00');
  });
});

describe('commute_advice when trips are hard to find', () => {
  test('looks further ahead when the next 90 minutes are empty, and says so', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [{ route: '1', calls: ['A 17:00', 'B 17:10'] }],
    });
    const later = await advise(city, { from: city.stop('A'), to: city.stop('B') });
    assert.deepEqual(itineraries(later), ['A 17:00 - B 17:10']);
    assert.match(later.notes.join(), /No trip leaves in the 90 minutes/);
    const yesterday = await advise(city, { from: city.stop('A'), to: city.stop('B'), arrive_by: '2027-03-10T09:00' });
    assert.equal(yesterday.options[0]?.leave_at, '2027-03-09T17:00:00-05:00');
  });

  test('says which end has no stop nearby', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [{ route: '1', calls: ['A 08:00', 'B 08:10'] }],
    });
    const nowhere = place([0, 5000]);
    const start = await advise(city, { from: nowhere, to: city.stop('B') });
    assert.deepEqual(start.options, []);
    assert.match(start.notes.join(), /no OC Transpo stop with service within 800 m of the start/);
    const end = await advise(city, { from: city.stop('A'), to: nowhere });
    assert.match(end.notes.join(), /no OC Transpo stop with service within 800 m of the destination/);
  });

  test('says when nothing is scheduled', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [{ route: '1', calls: ['A 08:00', 'B 08:10'] }],
    });
    const result = await advise(city, { from: city.stop('B'), to: city.stop('A') });
    assert.deepEqual(result.options, []);
    assert.match(result.notes.join(), /nothing is scheduled in the 24 hours after/);
  });

  test('rejects requests it cannot answer', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [{ route: '1', calls: ['A 08:00', 'B 08:10'] }],
    });
    const ends = { from: city.stop('A'), to: city.stop('B') };
    await rejectsWith(advise(city, { ...ends, depart_at: '2027-03-09T08:00', arrive_by: '2027-03-09T09:00' }), 'INVALID_INPUT');
    await rejectsWith(advise(city, { from: city.stop('A'), to: city.stop('A') }), 'INVALID_INPUT');
    await rejectsWith(advise(city, { from: {}, to: city.stop('B') }), 'INVALID_INPUT');
    await rejectsWith(advise(city, { ...ends, depart_at: 'soon' }), 'INVALID_INPUT');
    await rejectsWith(advise(city, { ...ends, arrive_by: '2027-04-02T08:00' }), 'OUT_OF_FEED_RANGE');
    await rejectsWith(advise(city, { from: { stop_code: '9999' }, to: city.stop('B') }), 'UNKNOWN_STOP');
  });
});

describe('commute_advice road events', () => {
  // The line goes 2 km north, turns, goes 2 km east to B, then 2 km further to C.
  const turning = (route: string) =>
    tinyCity({
      stops: { A: [0, 0], B: [2000, 2000], C: [4000, 2000] },
      trips: [{ route, calls: ['A 08:00', 'B 08:10', 'C 08:20'], along: [[0, 0], [0, 2000], [4000, 2000]] }],
    });

  async function eventIds(route: string, ...events: object[]) {
    const city = await turning(route);
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B') }, cityReporting(...events));
    return result.options.flatMap((option) => option.legs.flatMap((leg) => (leg.kind === 'ride' ? leg.road_events : [])));
  }

  test('lists events on the streets the bus uses between boarding and getting off', async () => {
    const onPath = eventAt(1, [30, 1000]);
    const tooFarAside = eventAt(2, [50, 1000]);
    const onStraightLineOnly = eventAt(3, [1000, 1000]);
    const beyondWhereTheRiderGetsOff = eventAt(4, [3000, 2000]);
    const events = await eventIds('7', onPath, tooFarAside, onStraightLineOnly, beyondWhereTheRiderGetsOff);
    assert.deepEqual(events, [
      {
        id: 1,
        type: 'CONSTRUCTION',
        priority: 'HIGH',
        headline: 'Event 1',
        message: 'Message 1',
        lanes: 'right lane closed',
        distance_m: 30,
        timing: 'unknown',
      },
    ]);
  });

  test('leaves out events that are not in effect during the ride', async () => {
    const onRoute: Spot = [0, 1000];
    const events = await eventIds(
      '7',
      eventAt(1, onRoute, { start: '2027-03-09T08:09', end: '2027-03-09T12:00' }),
      eventAt(2, onRoute, { start: '2027-03-09T08:11', end: '2027-03-09T12:00' }),
      eventAt(3, onRoute, { start: '2027-03-08T06:00', end: '2027-03-09T07:59' }),
      { ...eventAt(4, onRoute), status: 'CLOSED' },
    );
    assert.deepEqual(events.map((event) => [event.id, event.timing]), [[1, 'in_effect']]);
  });

  test('does not attach road events to the O-Train', async () => {
    const event = eventAt(1, [0, 1000]);
    assert.equal((await eventIds('7', event)).length, 1);
    assert.deepEqual(await eventIds('L1', event), []);
  });

  test('labels only options without events, and still returns trips when the City feed fails', async () => {
    const city = await turning('7');
    const ends = { from: city.stop('A'), to: city.stop('B') };
    const affected = await advise(city, ends, cityReporting(eventAt(1, [0, 1000])));
    assert.ok(!affected.options[0]?.labels.includes('no_road_events'));

    for (const broken of [CITY_DOWN, createTrafficFeeds(async () => ({ unexpected: true }))]) {
      const result = await advise(city, ends, broken);
      assert.deepEqual(itineraries(result), ['A 08:00 - B 08:10']);
      assert.equal(result.road_check.status, 'unavailable');
      assert.ok(!result.options[0]?.labels.includes('no_road_events'));
      assert.match(commuteAdviceText(result), /Road events could not be checked/);
    }
  });

  test('warns that a trip more than a day ahead is checked against the events published now', async () => {
    const city = await turning('7');
    const ends = { from: city.stop('A'), to: city.stop('B') };
    const warning = /more than a day ahead/;
    assert.match((await advise(city, { ...ends, depart_at: '2027-03-11T08:00' })).notes.join(), warning);
    assert.doesNotMatch((await advise(city, ends)).notes.join(), warning);
  });
});
