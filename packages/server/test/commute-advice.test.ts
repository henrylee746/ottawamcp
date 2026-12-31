import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import {
  commuteAdvice,
  commuteAdviceInput,
  commuteAdviceOutput,
  type CommuteAdviceResult,
  commuteAdviceText,
} from '../src/tools/commute-advice.ts';
import { createReliabilityHistory } from '../src/reliability/history.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readFixture } from './helpers.ts';
import { liveFeedBytes, unix, vehicleFeedBytes } from './live-feed-bytes.ts';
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
  const { result } = await commuteAdvice({ schedule: city.schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now: NOW }, commuteAdviceInput.parse(input));
  return commuteAdviceOutput.parse(result);
}

/** "A 08:00 - B 08:10" per ride and "walk 260" per walk. Seconds show only when they are not zero. */
function itineraries(result: CommuteAdviceResult): string[] {
  const clock = (time: string) => time.slice(11, 19).replace(/:00$/, '');
  return result.options.map((option) =>
    option.legs
      .map((leg) =>
        leg.kind === 'walk' || leg.kind === 'bike'
          ? `${leg.kind} ${leg.metres}`
          : `${leg.from.name} ${clock(leg.depart)} - ${leg.to.name} ${clock(leg.arrive)}`,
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
        park_and_ride: null,
        fare: {
          currency: 'CAD',
          amount: 4.1,
          cash_amount: 4.15,
          agency: 'oc-transpo',
          transfers_included: true,
          note: 'Adult single-ride estimate from published fares (PRESTO/O-Payment or STO Multi e-wallet). Youth, senior, low-income discounts, and passes are not applied.',
        },
        leave_at: '2027-03-09T08:00:00-05:00',
        arrive_at: '2027-03-09T08:10:00-05:00',
        duration_minutes: 10,
        transfers: 0,
        walk_metres: 0,
        labels: ['earliest_arrival', 'latest_departure', 'fewest_transfers', 'no_road_events'],
        legs: [
          {
            kind: 'ride',
            agency: 'oc-transpo',
            route: '7',
            mode: 'bus',
            headsign: '7 headsign',
            trip_id: '20270309:trip0',
            from: { stop_code: '1001', name: 'A', platform: null, wheelchair_boarding: 'unknown' },
            to: { stop_code: '1002', name: 'B', platform: null, wheelchair_boarding: 'unknown' },
            status: 'scheduled',
            depart: '2027-03-09T08:00:00-05:00',
            arrive: '2027-03-09T08:10:00-05:00',
            scheduled_depart: '2027-03-09T08:00:00-05:00',
            scheduled_arrive: '2027-03-09T08:10:00-05:00',
            before_start_time: true,
            due_to_start: false,
            wheelchair_accessible: 'unknown',
            road_events: [],
            service_alerts: [],
            bus_notice: null,
          },
        ],
      },
    ]);
    assert.deepEqual(result.request, { kind: 'depart_at', time: '2027-03-09T07:30:00-05:00', walk_limit_m: 800, change_walk_limit_m: 300, exclude: [] });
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
    assert.deepEqual(ride.to, { stop_code: null, name: 'B', platform: null, wheelchair_boarding: 'unknown' });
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

describe('commute_advice for riders who walk less or more', () => {
  test('a walk limit moves how far the first and last stops may be', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10'] }],
    });
    const start = place([-600, 0]);
    assert.deepEqual(itineraries(await advise(city, { from: start, to: city.stop('B') })), ['walk 780, A 08:00 - B 08:10']);
    const shorter = await advise(city, { from: start, to: city.stop('B'), walk_limit_m: 500 });
    assert.deepEqual(shorter.options, []);
    assert.match(shorter.notes.join(), /no OC Transpo or STO stop with service within 500 m of the start/);

    const further = place([-1000, 0]);
    assert.deepEqual((await advise(city, { from: further, to: city.stop('B') })).options, []);
    const longer = await advise(city, { from: further, to: city.stop('B'), walk_limit_m: 1200 });
    assert.deepEqual(itineraries(longer), ['walk 1300, A 08:00 - B 08:10']);
    assert.deepEqual(longer.request, { kind: 'depart_at', time: '2027-03-09T07:30:00-05:00', walk_limit_m: 1200, change_walk_limit_m: 450, exclude: [] });
  });

  test('walks between vehicles scale with the walk limit', async () => {
    // B and C are 400 m apart: too far to change at the default 300 m, close enough at 450 m.
    const city = await tinyCity({
      stops: { A: far(0), B: far(3), C: [3000, 400], D: [3000, 4000] },
      trips: [
        { route: '1', calls: ['A 08:00', 'B 08:10'] },
        { route: '2', calls: ['C 08:30', 'D 08:40'] },
      ],
    });
    const ends = { from: city.stop('A'), to: city.stop('D') };
    assert.deepEqual((await advise(city, ends)).options, []);
    assert.deepEqual(itineraries(await advise(city, { ...ends, walk_limit_m: 1200 })), ['A 08:00 - B 08:10, walk 520, C 08:30 - D 08:40']);
  });

  test('refuses walk limits out of range', () => {
    for (const walk_limit_m of [50, 5000, 300.5]) {
      assert.equal(commuteAdviceInput.safeParse({ from: {}, to: {}, walk_limit_m }).success, false);
    }
  });
});

describe('commute_advice leaving out kinds of service', () => {
  test('plans without the routes left out, and says what was left out', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      trips: [
        { route: '612', calls: ['A 08:00', 'B 08:10'] },
        { route: '7', calls: ['A 08:20', 'B 08:30'] },
      ],
    });
    const ends = { from: city.stop('A'), to: city.stop('B') };
    const all = await advise(city, ends);
    assert.deepEqual(itineraries(all), ['A 08:00 - B 08:10', 'A 08:20 - B 08:30']);
    assert.deepEqual(await advise(city, { ...ends, exclude: [] }), all);

    const result = await advise(city, { ...ends, exclude: ['school'] });
    assert.deepEqual(itineraries(result), ['A 08:20 - B 08:30']);
    assert.deepEqual(result.request.exclude, ['school']);
    assert.ok(!result.notes.some((note) => note.includes('excluded')));
    assert.match(commuteAdviceText(result), /^A \(1001\) to B \(1002\), leaving from 2027-03-09 07:30, excluding school:/);
  });

  test('with no transit left, still offers the walk and says why', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(1) },
      trips: [{ route: '612', calls: ['A 07:50', 'B 07:55'] }],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B'), exclude: ['school'] });
    assert.deepEqual(itineraries(result), ['walk 1300']);
    assert.equal(result.notes[0], 'With school excluded, no transit trip was found. Excluding less may find one.');
  });

  test('refuses a kind of service it does not know', () => {
    assert.equal(commuteAdviceInput.safeParse({ from: {}, to: {}, exclude: ['streetcar'] }).success, false);
  });
});

describe('commute_advice wheelchair access', () => {
  test('says whether each stop and vehicle takes a wheelchair, as the timetable does', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      wheelchair: { A: 1, B: 2 },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10'], wheelchair: 1 }],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B') });
    const [ride] = result.options[0]?.legs ?? [];
    assert.ok(ride?.kind === 'ride');
    assert.equal(ride.from.wheelchair_boarding, 'yes');
    assert.equal(ride.to.wheelchair_boarding, 'no');
    assert.equal(ride.wheelchair_accessible, 'yes');
    assert.match(commuteAdviceText(result), /off at B 08:10 \(scheduled\), wheelchair: vehicle yes, boarding stop yes, exit stop no/);
    assert.ok(!result.notes.some((note) => note.includes('wheelchair')));
  });

  test('keeps blanks and zeros as unknown, and says so', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3) },
      wheelchair: { A: 0 },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:10'], wheelchair: 0 }],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B') });
    const [ride] = result.options[0]?.legs ?? [];
    assert.ok(ride?.kind === 'ride');
    assert.deepEqual([ride.from.wheelchair_boarding, ride.to.wheelchair_boarding, ride.wheelchair_accessible], ['unknown', 'unknown', 'unknown']);
    assert.doesNotMatch(commuteAdviceText(result), /wheelchair:/);
    assert.match(result.notes.join(), /wheelchair_boarding is unknown/);
  });
});

describe('commute_advice Park & Ride', () => {
  // Nothing within walking distance of home. Lots: one behind it, one on the way, one next to work.
  const HOME = place([0, 0]);
  const lot = (id: number, name: string, spot: Spot, fields: Record<string, unknown> = {}) => ({
    id,
    name,
    ...place(spot),
    capacity: 100,
    ...fields,
  });
  const fixtureLot = (name: string) => {
    const { park_and_rides } = readFixture('park_and_ride.json') as {
      park_and_rides: { name: string; notes: string; permits_required: boolean }[];
    };
    const found = park_and_rides.find((item) => item.name === name);
    if (!found) throw new Error(`no fixture lot ${name}`);
    return found;
  };
  const LOTS = [lot(1, 'Behind', [-2000, 0]), lot(2, 'On the way', [5000, 0]), lot(3, 'Next to work', [11_000, 0])];
  const cityWithLots = (lots: unknown) =>
    createTrafficFeeds(async (url) => {
      if (url.includes('/park_and_ride')) {
        if (lots === null) throw new Error('ECONNREFUSED');
        return { park_and_rides: lots };
      }
      return { events: [] };
    });
  const commute = () =>
    tinyCity({
      stops: { S: [5000, 100], N: [11_000, 100], W: far(12) },
      trips: [
        { route: '9', calls: ['S 08:00', 'W 08:20'] },
        { route: '8', calls: ['N 08:05', 'W 08:10'] },
      ],
    });

  test('adds one option that drives to the nearest lot on the way and rides from there', async () => {
    const city = await commute();
    const { result, meta } = await commuteAdvice(
      { schedule: city.schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic: cityWithLots(LOTS), now: NOW },
      commuteAdviceInput.parse({ from: HOME, to: city.stop('W'), park_and_ride: true }),
    );
    const parsed = commuteAdviceOutput.parse(result);
    assert.equal(parsed.options.length, 1);
    const [option] = parsed.options;
    assert.deepEqual(option?.park_and_ride, {
      lot_id: 2,
      name: 'On the way',
      ...place([5000, 0]),
      straight_line_m: 5000,
      permits_required: null,
      free_parking_available: null,
      notes: null,
    });
    assert.deepEqual(itineraries(parsed), ['walk 130, S 08:00 - W 08:20']);
    assert.equal(option?.leave_at, '2027-03-09T07:58:11-05:00');
    assert.deepEqual(option?.labels, ['no_road_events']);
    assert.equal(meta['ottawamcp/paths'].length, 1);
    assert.match(parsed.notes.join(), /no OC Transpo or STO stop with service within 800 m of the start/);
    assert.match(parsed.notes.join(), /drives to On the way first.*not timed/);
    assert.match(commuteAdviceText(parsed), /1\. Park & Ride: drive 5\.0 km in a straight line to On the way \(not timed\), then 07:58 to 08:20/);
  });

  test('comes last and takes no labels from the timed options', async () => {
    const city = await commute();
    const result = await advise(city, { from: city.stop('S'), to: city.stop('W'), park_and_ride: true }, cityWithLots(LOTS));
    assert.deepEqual(
      result.options.map((option) => [option.park_and_ride?.name ?? null, option.labels.filter((label) => label !== 'no_road_events')]),
      [
        [null, ['earliest_arrival', 'latest_departure', 'fewest_transfers']],
        ['On the way', []],
      ],
    );
  });

  test('is only looked for when asked, and says why when there is none', async () => {
    const city = await commute();
    const ends = { from: HOME, to: city.stop('W') };
    assert.deepEqual((await advise(city, ends, cityWithLots(LOTS))).options, []);
    const behind = await advise(city, { ...ends, park_and_ride: true }, cityWithLots([LOTS[0]]));
    assert.deepEqual(behind.options, []);
    assert.match(behind.notes.join(), /No Park & Ride option/);
    const down = await advise(city, { ...ends, park_and_ride: true }, cityWithLots(null));
    assert.match(down.notes.join(), /Park & Ride lots could not be read/);
  });

  test('drives to the lot on the trip, not one 76 degrees off it', async () => {
    // Three lots sit 76° off the straight trip and closer to home than the lot at the destination.
    const offTrip = (metres: number): Spot => [
      Math.round(metres * Math.cos((76 * Math.PI) / 180)),
      Math.round(metres * Math.sin((76 * Math.PI) / 180)),
    ];
    const aside = offTrip(4_000);
    const city = await tinyCity({
      stops: { A: [aside[0], aside[1] + 100], D: [22_000, 100], W: [24_000, 0] },
      trips: [
        { route: '1', calls: ['A 08:00', 'W 08:25'] },
        { route: '2', calls: ['D 08:00', 'W 08:08'] },
      ],
    });
    const lots = [
      lot(1, 'Off to the side', aside),
      lot(2, 'Also off', offTrip(5_500)),
      lot(3, 'Still off', offTrip(7_000)),
      lot(4, 'At the destination', [22_000, 0]),
    ];
    const result = await advise(city, { from: HOME, to: city.stop('W'), park_and_ride: true }, cityWithLots(lots));
    assert.equal(result.options.find((option) => option.park_and_ride)?.park_and_ride?.name, 'At the destination');
  });

  test('rides from the lot without the routes left out', async () => {
    const city = await tinyCity({
      stops: { S: [5000, 100], W: far(12) },
      trips: [
        { route: '609', calls: ['S 08:00', 'W 08:20'] },
        { route: '9', calls: ['S 08:30', 'W 08:50'] },
      ],
    });
    const parked = async (exclude: string[]) =>
      (await advise(city, { from: HOME, to: city.stop('W'), park_and_ride: true, exclude }, cityWithLots(LOTS))).options
        .flatMap((option) => option.legs)
        .flatMap((leg) => (leg.kind === 'ride' ? [`${leg.route} ${leg.depart.slice(11, 16)}`] : []));
    assert.deepEqual(await parked([]), ['609 08:00']);
    assert.deepEqual(await parked(['school']), ['9 08:30']);
  });

  test('does not use a lot past the destination', async () => {
    const city = await tinyCity({
      stops: { P: [14_000, 100], W: far(12) },
      trips: [{ route: '1', calls: ['P 08:00', 'W 08:10'] }],
    });
    const result = await advise(city, { from: HOME, to: city.stop('W'), park_and_ride: true }, cityWithLots([lot(1, 'Past the destination', [14_000, 0])]));
    assert.equal(result.options.some((option) => option.park_and_ride), false);
    assert.match(result.notes.join(), /No Park & Ride option/);
  });

  test('says the City permit note on a weekday morning trip to Baseline', async () => {
    const baseline = fixtureLot('Baseline');
    const city = await tinyCity({
      stops: { S: [5000, 100], Baseline: far(12) },
      trips: [{ route: '9', calls: ['S 08:00', 'Baseline 08:20'] }],
    });
    const result = await advise(
      city,
      { from: HOME, to: city.stop('Baseline'), park_and_ride: true },
      cityWithLots([{ ...baseline, ...place([5000, 0]) }]),
    );
    const parked = result.options.find((option) => option.park_and_ride)?.park_and_ride;
    assert.equal(parked?.name, 'Baseline');
    assert.equal(baseline.notes, 'Permits are required to park in this lot on weekdays before 11 am.');
    assert.equal(parked?.notes, baseline.notes);
    assert.equal(parked?.permits_required, baseline.permits_required);
    assert.match(commuteAdviceText(result), /Permits are required to park in this lot on weekdays before 11 am/);
  });

  test('says when the City note says free parking ended', async () => {
    const city = await tinyCity({
      stops: { S: [5000, 100], W: far(12) },
      trips: [{ route: '9', calls: ['S 19:10', 'W 19:30'] }],
    });
    const result = await advise(
      city,
      { from: HOME, to: city.stop('W'), park_and_ride: true, depart_at: '2027-03-09T19:00' },
      cityWithLots([
        lot(4, 'Evening lot', [5000, 0], {
          permits_required: false,
          free_parking_available: false,
          notes: 'Free parking ended at 18:30.',
        }),
      ]),
    );
    const parked = result.options.find((option) => option.park_and_ride)?.park_and_ride;
    assert.equal(parked?.notes, 'Free parking ended at 18:30.');
    assert.equal(parked?.free_parking_available, false);
    assert.match(commuteAdviceText(result), /Free parking ended at 18:30/);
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
    assert.match(start.notes.join(), /no OC Transpo or STO stop with service within 800 m of the start/);
    const end = await advise(city, { from: city.stop('A'), to: nowhere });
    assert.match(end.notes.join(), /no OC Transpo or STO stop with service within 800 m of the destination/);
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

  test('shows late share on a bus leg with enough history and omits it when history is thin', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(3), C: far(6) },
      trips: [
        { route: '7', calls: ['A 08:00', 'B 08:10'] },
        { route: '8', calls: ['B 08:15', 'C 08:25'] },
      ],
    });
    const history = createReliabilityHistory(join(mkdtempSync(join(tmpdir(), 'ottawamcp-leg-')), 'reliability.sqlite'), { write: true });
    const dates = [20270309, 20270310, 20270311, 20270312];
    history.record(
      Array.from({ length: 12 }, (_, i) => ({
        route: '7',
        date: dates[i % 4]!,
        trip: `t${i}`,
        observations: [
          { sequence: 1, stop: '1001', scheduled: 8 * 3600, delay: 600 },
          ...(i < 8 ? [{ sequence: 2, stop: '1001', scheduled: 8 * 3600 + 60, delay: 600 }] : []),
        ],
      })),
      NOW,
    );
    history.record([{ route: '8', date: 20270309, trip: 'thin', observations: [{ sequence: 1, stop: '1002', scheduled: 8 * 3600 + 15 * 60, delay: 600 }] }], NOW);
    const { result } = await commuteAdvice(
      { schedule: city.schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic: cityReporting(), now: NOW, reliability: history },
      commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('C') }),
    );
    const rides = commuteAdviceOutput.parse(result).options[0]!.legs.filter((leg) => leg.kind === 'ride');
    assert.equal(rides[0]?.late_share, 1);
    assert.equal(rides[0]?.trips, 12);
    assert.equal(rides[1]?.late_share, undefined);
    assert.equal(rides[1]?.trips, undefined);
    const brief = await commuteAdvice(
      { schedule: city.schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic: cityReporting(), now: NOW, reliability: history },
      commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('C'), brief: true }),
    );
    const briefRide = brief.result.options[0]!.legs.find((leg) => leg.kind === 'ride');
    assert.equal(briefRide && 'late_share' in briefRide ? briefRide.late_share : undefined, undefined);
    history.close();
  });

  test('shows late share on an STO bus leg using its GTFS stop id', async () => {
    const { importGtfs } = await import('../src/schedule/import.ts');
    const { openSchedule } = await import('../src/schedule/schedule.ts');
    const { directorySource } = await import('../src/schedule/sources.ts');
    const { FIXTURES } = await import('./helpers.ts');
    const dbPath = join(mkdtempSync(join(tmpdir(), 'ottawamcp-sto-leg-db-')), 'gtfs.sqlite');
    await importGtfs(
      [
        { agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) },
        { agency: 'sto', source: directorySource(join(FIXTURES, 'sto-gtfs')) },
      ],
      dbPath,
    );
    const combined = openSchedule(dbPath)!;
    const history = createReliabilityHistory(join(mkdtempSync(join(tmpdir(), 'ottawamcp-sto-leg-')), 'reliability.sqlite'), { write: true });
    const dates = [20270309, 20270310, 20270311, 20270312];
    try {
      history.record(
        Array.from({ length: 10 }, (_, i) => ({
          agency: 'sto' as const,
          route: '15',
          date: dates[i % 4]!,
          trip: `sto:t${i}`,
          dayType: 'weekday' as const,
          observations: [
            { sequence: 1, stop: 'RA', scheduled: 8 * 3600 + 20 * 60, delay: 600 },
            { sequence: 2, stop: 'RA', scheduled: 8 * 3600 + 21 * 60, delay: 600 },
          ],
        })),
        NOW,
      );
      const { result } = await commuteAdvice(
        { schedule: combined, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic: cityReporting(), now: Temporal.Instant.from('2027-03-09T07:30-05:00'), reliability: history },
        commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } }),
      );
      const stoRide = commuteAdviceOutput.parse(result).options[0]!.legs.find((leg) => leg.kind === 'ride' && leg.agency === 'sto');
      assert.ok(stoRide && stoRide.kind === 'ride');
      assert.equal(stoRide.late_share, 1);
      assert.equal(stoRide.trips, 10);
    } finally {
      history.close();
      combined.close();
    }
  });
});

describe('commute_advice modes', () => {
  test('filters trips to O-Train only or bus only, and keeps both when unset or both given', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(4) },
      trips: [
        { route: 'L1', calls: ['A 08:05', 'B 08:15'] },
        { route: '7', calls: ['A 08:00', 'B 08:12'] },
      ],
    });
    const routesOf = (result: CommuteAdviceResult) =>
      result.options.map((option) => option.legs.flatMap((leg) => (leg.kind === 'ride' ? [leg.route] : [])).join('+'));

    assert.deepEqual(routesOf(await advise(city, { from: city.stop('A'), to: city.stop('B') })), ['7', 'L1']);
    assert.deepEqual(routesOf(await advise(city, { from: city.stop('A'), to: city.stop('B'), modes: ['o-train', 'bus'] })), ['7', 'L1']);
    assert.deepEqual(routesOf(await advise(city, { from: city.stop('A'), to: city.stop('B'), modes: ['o-train'] })), ['L1']);
    assert.deepEqual(routesOf(await advise(city, { from: city.stop('A'), to: city.stop('B'), modes: ['bus'] })), ['7']);
  });

  test('reports no O-Train trip when only buses serve the stops, and does not allow empty modes', async () => {
    const city = await tinyCity({
      stops: { A: far(0), B: far(4) },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:12'] }],
    });
    const result = await advise(city, { from: city.stop('A'), to: city.stop('B'), modes: ['o-train'] });
    assert.equal(result.options.length, 0);
    assert.ok(result.notes.some((note) => note.startsWith('No O-Train trip:')));
    assert.equal(commuteAdviceInput.safeParse({ from: city.stop('A'), to: city.stop('B'), modes: [] }).success, false);
    assert.equal(commuteAdviceInput.safeParse({ from: city.stop('A'), to: city.stop('B'), modes: ['ferry'] }).success, false);
  });

  test('park_and_ride respects the selected transit mode', async () => {
    const city = await tinyCity({
      stops: { Home: far(0), BusLotStop: far(2), TrainLotStop: far(5), Dest: far(10) },
      trips: [
        { route: '7', calls: ['BusLotStop 08:00', 'Dest 08:25'] },
        { route: 'L1', calls: ['TrainLotStop 08:00', 'Dest 08:15'] },
      ],
    });
    const lot = (id: number, name: string, spot: Spot) => {
      const { latitude, longitude } = place(spot);
      return { id, name, latitude, longitude, capacity: 100, status: 'OPEN' };
    };
    const traffic = createTrafficFeeds(async (url) =>
      url.endsWith('/park_and_ride')
        ? { park_and_rides: [lot(1, 'Bus Lot', far(2)), lot(2, 'Train Lot', far(5))] }
        : { events: [] },
    );

    const anyMode = await advise(city, { from: city.stop('Home'), to: city.stop('Dest'), park_and_ride: true }, traffic);
    assert.equal(anyMode.options.find((option) => option.park_and_ride)?.park_and_ride?.name, 'Bus Lot');

    const trainOnly = await advise(city, { from: city.stop('Home'), to: city.stop('Dest'), modes: ['o-train'], park_and_ride: true }, traffic);
    const parked = trainOnly.options.find((option) => option.park_and_ride);
    assert.equal(parked?.park_and_ride?.name, 'Train Lot');
    assert.deepEqual(
      parked?.legs.filter((leg) => leg.kind === 'ride').map((leg) => leg.mode),
      ['o-train'],
    );
  });
});

describe('commute_advice before a trip starts', () => {
  type Bus = Parameters<typeof vehicleFeedBytes>[1][number];

  async function ride(calls: string[], depart: string, arrive: string, brief = false, buses: readonly Bus[] = []) {
    const city = await tinyCity({ stops: { X: far(-3), A: far(0), B: far(3) }, trips: [{ route: '7', calls }] });
    const boarding = calls.findIndex((call) => call.startsWith('A '));
    const live = createLiveFeed(
      'key',
      async (kind) =>
        kind === 'trips'
          ? liveFeedBytes('07:29', [{ trip: 'trip0', calls: [{ sequence: boarding, depart }, { sequence: boarding + 1, arrive }] }])
          : vehicleFeedBytes('07:30', buses),
      () => unix('07:30') * 1000,
    );
    const input = commuteAdviceInput.parse({ from: city.stop('A'), to: city.stop('B'), depart_at: '2027-03-09T07:30', brief });
    const { result } = await commuteAdvice({ schedule: city.schedule, live, alerts: NO_SERVICE_ALERTS, traffic: cityReporting(), now: NOW }, input);
    const leg = result.options[0]!.legs.find((item) => item.kind === 'ride')!;
    return { beforeStart: leg.before_start_time, due: leg.due_to_start, label: /\((not started yet[^)]*|due to start|live[^)]*)\)/.exec(commuteAdviceText(result))?.[1] };
  }

  const reporting = (trip: string): Bus => ({ trip, route: '7', number: '4601', ...place(far(-2)), seen: '07:30' });

  test('a prediction that only repeats the timetable is not said to be on time until the trip is due to have started', async () => {
    assert.deepEqual(await ride(['A 08:00', 'B 08:10'], '08:00', '08:10'), { beforeStart: true, due: false, label: 'not started yet' });
    assert.deepEqual(await ride(['X 07:20', 'A 07:40', 'B 07:50'], '07:40', '07:50'), { beforeStart: false, due: false, label: 'live, on time' });
  });

  test('a predicted delay still shows before the start, and a brief answer says the same', async () => {
    assert.deepEqual(await ride(['A 08:00', 'B 08:10'], '08:03', '08:13'), { beforeStart: true, due: false, label: 'not started yet, expected 3 min late' });
    assert.deepEqual(await ride(['A 08:00', 'B 08:10'], '08:00', '08:10', true), { beforeStart: true, due: undefined, label: 'not started yet' });
  });

  test('a trip just past its start is due to start until its bus reports, in a brief answer too', async () => {
    const calls = ['X 07:29', 'A 07:40', 'B 07:50'];
    const other = [reporting('other')];
    assert.deepEqual(await ride(calls, '07:40', '07:50', false, other), { beforeStart: false, due: true, label: 'due to start' });
    assert.deepEqual(await ride(calls, '07:40', '07:50', true, other), { beforeStart: undefined, due: true, label: 'due to start' });
    assert.deepEqual(await ride(calls, '07:40', '07:50', false, [reporting('trip0')]), { beforeStart: false, due: false, label: 'live, on time' });
    assert.deepEqual(await ride(calls, '07:43', '07:53', false, other), { beforeStart: false, due: true, label: 'live, 3 min late' });
  });
});
