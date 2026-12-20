import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import { RULES } from '../src/planner/rules.ts';
import {
  commuteAdvice,
  commuteAdviceInput,
  commuteAdviceOutput,
  commuteAdviceReply,
  commuteAdviceText,
} from '../src/tools/commute-advice.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { place, type Spot, tinyCity, type TinyCity } from './tiny-city.ts';

const NOW = Temporal.Instant.from('2027-03-09T07:30-05:00');
const EMPTY_TRAFFIC = createTrafficFeeds(async () => ({ events: [], park_and_rides: [] }));

async function advise(city: TinyCity, input: Record<string, unknown>, traffic = EMPTY_TRAFFIC) {
  const { result } = await commuteAdvice(
    { schedule: city.schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now: NOW },
    commuteAdviceInput.parse(input),
  );
  return { raw: commuteAdviceReply.parse(result), parsed: input.brief ? (null as never) : commuteAdviceOutput.parse(result) };
}

function lotAt(id: number, name: string, spot: Spot) {
  return { id, name, notes: 'Free parking.', permits_required: false, ...place(spot), capacity: 100 };
}

describe('bike-to-transit and bike-only routing', () => {
  test('reaches a stop beyond walking range with bikeLockSeconds, and leaves default walking unchanged', async () => {
    const city = await tinyCity({
      stops: { A: [1500, 0], B: [10_000, 0] },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:20'] }],
    });

    const walking = (await advise(city, { from: place([0, 0]), to: city.stop('B') })).parsed;
    assert.equal(walking.options.length, 0);
    assert.ok(walking.notes.some((note) => note.includes('within 800 m')));

    const biking = (await advise(city, { from: place([0, 0]), to: city.stop('B'), bike: true })).parsed;
    assert.equal(biking.options.length, 1);
    const option = biking.options[0]!;
    assert.equal(option.walk_metres, 0);
    assert.ok(option.bike_metres && option.bike_metres > 1500);
    assert.equal(option.legs[0]?.kind, 'bike');
    assert.equal(option.legs[1]?.kind, 'ride');

    const rideSeconds = Math.ceil((1500 * RULES.bikeDetourFactor) / RULES.bikeMetresPerSecond);
    const bikeLeg = option.legs[0]!;
    const leaveMs = Temporal.Instant.from(bikeLeg.depart).epochMilliseconds;
    const arriveMs = Temporal.Instant.from(bikeLeg.arrive).epochMilliseconds;
    const legSeconds = Math.round((arriveMs - leaveMs) / 1000);
    assert.equal(legSeconds, rideSeconds + RULES.bikeLockSeconds);
  });

  test('offers a bike-only option up to 8 km without fare or lock time', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [5000, 0] },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:20'] }],
    });

    const { parsed } = await advise(city, { from: place([0, 0]), to: place([4000, 0]), bike: true });
    const bikeOnly = parsed.options.find((opt) => opt.legs.length === 1 && opt.legs[0]?.kind === 'bike');
    assert.ok(bikeOnly);
    assert.equal(bikeOnly.fare, null);
    assert.equal(bikeOnly.walk_metres, 0);
    assert.ok(bikeOnly.bike_metres && bikeOnly.bike_metres > 4000);

    const expectedSeconds = Math.ceil((4000 * RULES.bikeDetourFactor) / RULES.bikeMetresPerSecond);
    const leg = bikeOnly.legs[0]!;
    const legSeconds = Math.round(
      (Temporal.Instant.from(leg.arrive).epochMilliseconds - Temporal.Instant.from(leg.depart).epochMilliseconds) / 1000,
    );
    assert.equal(legSeconds, expectedSeconds);

    const text = commuteAdviceText(parsed);
    assert.match(text, /bike only/);
    assert.match(text, /bike \d+ m to the destination/);
  });

  test('keeps transfers between stops as walk legs even when biking', async () => {
    const city = await tinyCity({
      stops: { A: [1500, 0], B: [5000, 0], C: [5150, 0], D: [12_000, 0] },
      trips: [
        { route: '7', calls: ['A 08:00', 'B 08:10'] },
        { route: 'L1', calls: ['C 08:15', 'D 08:30'] },
      ],
    });

    const { parsed } = await advise(city, { from: place([0, 0]), to: city.stop('D'), bike: true });
    assert.equal(parsed.options.length, 1);
    const option = parsed.options[0]!;
    assert.deepEqual(
      option.legs.map((leg) => leg.kind),
      ['bike', 'ride', 'walk', 'ride'],
    );
    assert.ok(option.bike_metres && option.bike_metres > 1500);
    assert.ok(option.walk_metres > 100);
  });

  test('omits bike_metres when biking is off and formats brief replies cleanly', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [5000, 0] },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:20'] }],
    });

    const walkResult = await advise(city, { from: city.stop('A'), to: city.stop('B') });
    assert.equal('bike_metres' in walkResult.parsed.options[0]!, false);

    const briefResult = await advise(city, { from: place([0, 0]), to: place([4000, 0]), bike: true, brief: true });
    assert.ok(commuteAdviceText(briefResult.raw).includes('bike only'));
    const bikeOnly = briefResult.raw.options.find((opt) => opt.legs.every((leg) => leg.kind === 'bike'));
    assert.ok(bikeOnly);
    assert.equal(bikeOnly.fare, undefined);
  });

  test('keeps Park & Ride options walking from the lot when bike is enabled', async () => {
    const city = await tinyCity({
      stops: { LotStop: [5200, 0], Dest: [12_000, 0] },
      trips: [{ route: '7', calls: ['LotStop 08:00', 'Dest 08:20'] }],
    });
    const traffic = createTrafficFeeds(async (url) =>
      url.includes('/park_and_ride') ? { park_and_rides: [lotAt(4, 'Midtown', [5000, 0])] } : { events: [] },
    );

    const { parsed } = await advise(city, { from: place([0, 0]), to: city.stop('Dest'), bike: true, park_and_ride: true }, traffic);
    const parkOption = parsed.options.find((opt) => opt.park_and_ride !== null);
    assert.ok(parkOption);
    assert.equal(parkOption.legs[0]?.kind, 'walk');
    assert.equal(parkOption.bike_metres, undefined);
  });

  test('does not add lock time when starting at a stop with zero bike distance', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [10_000, 0] },
      trips: [{ route: '7', calls: ['A 08:00', 'B 08:20'] }],
    });

    const { parsed } = await advise(city, { from: city.stop('A'), to: city.stop('B'), bike: true });
    assert.equal(parsed.options.length, 1);
    assert.equal(parsed.options[0]!.leave_at, '2027-03-09T08:00:00-05:00');
    assert.equal(parsed.options[0]!.bike_metres, undefined);
    assert.equal(parsed.options[0]!.legs[0]?.kind, 'ride');
  });
});
