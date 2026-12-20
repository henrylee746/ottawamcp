import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { parkAndRide, parkAndRideInput } from '../src/tools/park-and-ride.ts';
import { roadEvents, roadEventsInput } from '../src/tools/road-events.ts';
import { eventsAlongPath } from '../src/traffic/along-path.ts';
import { parseRoadEvents } from '../src/traffic/events.ts';
import { fixtureSchedule, fixtureTraffic, readFixture } from './helpers.ts';

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

const NOW = Temporal.Instant.from('2026-12-17T09:30-05:00');
const RIDEAU = { latitude: 45.426257, longitude: -75.691585 };
const BASELINE = { latitude: 45.3462, longitude: -75.7598 };

async function rejectsWith(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error) => error instanceof ToolError && error.code === code);
}

describe('road_events', () => {
  test('says when work inside its dates happens only part of the time, in either language', async () => {
    const schedule = [{ startDateTime: '2026-12-10T21:00', endDateTime: '2026-12-18T06:00' }];
    const messages = [
      'Highway 417 Eastbound - Nightly Construction.',
      'Travaux de construction nocturnes.',
      'Booth - off-peak lane reduction.',
      'Booth - réduction de voies hors-pointe.',
      'Beckwith reduced to 1 lane between 8:00am and 5:00pm.',
      'Beckwith réduit à 1 voie entre 8h00 et 17h00.',
    ];
    const event = (message: string, id: number) => ({
      id,
      eventType: 'CONSTRUCTION',
      status: 'ACTIVE',
      headline: 'Road work',
      message,
      schedule,
      geodata: { type: 'POINT', coordinates: '[-75.69, 45.42]' },
      updated: '2026-12-10 12:00:00',
    });
    const { traffic } = fixtureTraffic({
      'events-en': { events: [...messages, 'Closed between Eden and Edgewood until December 18th 7:00pm.'].map(event) },
    });
    const timings = async (now: string) => {
      const input = roadEventsInput.parse({ limit: 50 });
      const result = await roadEvents({ schedule: null, traffic, now: Temporal.Instant.from(now) }, input);
      return result.events.toSorted((a, b) => a.id - b.id).map((found) => found.timing);
    };
    assert.deepEqual(await timings('2026-12-17T10:49-05:00'), ['part_time', 'part_time', 'part_time', 'part_time', 'in_effect', 'in_effect', 'in_effect']);
    assert.deepEqual(await timings('2026-12-17T20:00-05:00'), [
      'part_time',
      'part_time',
      'part_time',
      'part_time',
      'not_in_effect',
      'not_in_effect',
      'in_effect',
    ]);
    assert.deepEqual(await timings('2026-12-19T10:49-05:00'), Array(7).fill('not_in_effect'));
  });

  test('reads a one-way field, an E/B headline, a both-ways phrase, and a French clock', () => {
    const feed = parseRoadEvents({
      events: [
        {
          id: 1,
          eventType: 'CONSTRUCTION',
          status: 'ACTIVE',
          headline: 'Highway 417',
          message: 'Daily construction.',
          direction: 'Eastbound',
          geodata: { type: 'POINT', coordinates: '[-75.7, 45.4]' },
          updated: '2026-12-10 12:00:00',
        },
        {
          id: 2,
          eventType: 'CONSTRUCTION',
          status: 'ACTIVE',
          headline: 'Clare E/B between Churchill and Kirkwood',
          message: 'Closed.',
          geodata: { type: 'POINT', coordinates: '[-75.7, 45.4]' },
          updated: '2026-12-10 12:00:00',
        },
        {
          id: 3,
          eventType: 'CONSTRUCTION',
          status: 'ACTIVE',
          headline: 'Bank',
          message: 'Lane reductions in each direction.',
          direction: 'Eastbound',
          geodata: { type: 'POINT', coordinates: '[-75.7, 45.4]' },
          updated: '2026-12-10 12:00:00',
        },
        {
          id: 4,
          eventType: 'CONSTRUCTION',
          status: 'ACTIVE',
          headline: 'Beckwith',
          message: 'Beckwith réduit à 1 voie entre 8h00 et 17h00.',
          direction: 'direction Est',
          geodata: { type: 'POINT', coordinates: '[-75.7, 45.4]' },
          updated: '2026-12-10 12:00:00',
        },
      ],
    });
    assert.deepEqual(
      feed.events.map((event) => [event.id, event.direction, event.dailyHours]),
      [
        [1, 'east', null],
        [2, 'east', null],
        [3, null, null],
        [4, 'east', { start: 8 * 60, end: 17 * 60 }],
      ],
    );
  });

  test('treats multi-direction prose and both-ways direction fields as null, keeps explicit daily clocks over nightly, and does not bridge MultiLineString parts', async () => {
    const parsed = parseRoadEvents({
      events: [
        {
          id: 10,
          eventType: 'CONSTRUCTION',
          status: 'ACTIVE',
          headline: 'Highway 417',
          message: 'Highway 417 eastbound and westbound lane reductions.',
          geodata: { type: 'POINT', coordinates: '[-75.7, 45.4]' },
          updated: '2026-12-10 12:00:00',
        },
        {
          id: 11,
          eventType: 'CONSTRUCTION',
          status: 'ACTIVE',
          headline: 'Off-ramp from westbound 417',
          message: 'Lane closures.',
          direction: 'Both directions',
          geodata: { type: 'POINT', coordinates: '[-75.7, 45.4]' },
          updated: '2026-12-10 12:00:00',
        },
        {
          id: 12,
          eventType: 'CONSTRUCTION',
          status: 'ACTIVE',
          headline: 'Nightly lane reductions',
          message: 'Nightly lane reductions between 9:00pm and 6:00am.',
          schedule: [{ startDateTime: '2026-12-10T21:00', endDateTime: '2026-12-18T06:00' }],
          geodata: { type: 'POINT', coordinates: '[-75.7, 45.4]' },
          updated: '2026-12-10 12:00:00',
        },
        {
          id: 13,
          eventType: 'CONSTRUCTION',
          status: 'ACTIVE',
          headline: 'Two disconnected segments',
          message: 'Closed.',
          geodata: {
            type: 'MULTILINESTRING',
            coordinates: JSON.stringify([
              [[-75.72, 45.42], [-75.71, 45.42]],
              [[-75.69, 45.42], [-75.68, 45.42]],
            ]),
          },
          updated: '2026-12-10 12:00:00',
        },
      ],
    });
    assert.equal(parsed.events[0]!.direction, null);
    assert.equal(parsed.events[1]!.direction, null);

    const { traffic } = fixtureTraffic({ 'events-en': { events: [{ id: 12, eventType: 'CONSTRUCTION', status: 'ACTIVE', headline: 'Nightly lane reductions', message: 'Nightly lane reductions between 9:00pm and 6:00am.', schedule: [{ startDateTime: '2026-12-10T21:00', endDateTime: '2026-12-18T06:00' }], geodata: { type: 'POINT', coordinates: '[-75.7, 45.4]' }, updated: '2026-12-10 12:00:00' }] } });
    const atNight = await roadEvents({ schedule: null, traffic, now: Temporal.Instant.from('2026-12-17T22:00-05:00') }, roadEventsInput.parse({ limit: 10 }));
    assert.equal(atNight.events[0]!.timing, 'in_effect');

    const gap = { lat: 45.42, lon: -75.7 };
    const multiTraffic = fixtureTraffic({
      'events-en': {
        events: [
          {
            id: 13,
            eventType: 'CONSTRUCTION',
            status: 'ACTIVE',
            headline: 'Two disconnected segments',
            message: 'Closed.',
            geodata: {
              type: 'MULTILINESTRING',
              coordinates: JSON.stringify([
                [[-75.72, 45.42], [-75.71, 45.42]],
                [[-75.69, 45.42], [-75.68, 45.42]],
              ]),
            },
            updated: '2026-12-10 12:00:00',
          },
        ],
      },
    }).traffic;
    const nearGap = await roadEvents({ schedule: null, traffic: multiTraffic, now: NOW }, roadEventsInput.parse({ latitude: gap.lat, longitude: gap.lon, radius_m: 200 }));
    assert.equal(nearGap.events.length, 0);
    assert.equal(eventsAlongPath([parsed.events[3]!], [{ lat: 45.41, lon: -75.7 }, { lat: 45.43, lon: -75.7 }], NOW, NOW).length, 0);
  });

  test('says whether an event is within its scheduled window, since the City marks future events active', async () => {
    const { traffic } = fixtureTraffic();
    const at = async (time: string) => {
      const now = Temporal.Instant.from(time);
      const result = await roadEvents({ schedule, traffic, now }, roadEventsInput.parse({ limit: 50 }));
      return result.events.find((event) => event.id === 26267)?.timing;
    };
    assert.equal(await at('2026-03-23T05:59-04:00'), 'not_in_effect');
    assert.equal(await at('2026-03-23T06:00-04:00'), 'in_effect');
    assert.equal(await at('2026-12-18T19:00-05:00'), 'in_effect');
    assert.equal(await at('2026-12-18T19:01-05:00'), 'not_in_effect');
  });

  test('near a point: active events within the radius, nearest first, measured to the nearest vertex', async () => {
    const { traffic } = fixtureTraffic();
    const result = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ ...RIDEAU, radius_m: 1000 }));
    assert.deepEqual(
      result.events.map((event) => event.id),
      [900001, 900002],
    );
    const [first, second] = result.events;
    assert.ok(first && first.distance_m !== null && first.distance_m < 150);
    assert.ok(second && second.distance_m !== null && second.distance_m > 300 && second.distance_m < 450);
    assert.deepEqual([second.latitude, second.longitude], [45.424, -75.695]);
  });

  test('a point on the middle of a long segment is reported there, inside 1000 m', async () => {
    // Event 900002 runs from (-75.80, 45.40) to (-75.695, 45.424). This is the middle.
    const { traffic } = fixtureTraffic();
    const middle = { latitude: 45.412, longitude: -75.7475 };
    const result = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ ...middle, radius_m: 1000 }));
    const event = result.events.find((found) => found.id === 900002);
    assert.equal(event?.distance_m, 0);
    assert.deepEqual([event?.latitude, event?.longitude], [middle.latitude, middle.longitude]);
  });

  test('a stop code is searched around the stop', async () => {
    const { traffic } = fixtureTraffic();
    const result = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ stop_code: '3009', radius_m: 1000 }));
    assert.equal(result.origin?.stop_name, 'RIDEAU');
    assert.deepEqual(result.events.map((event) => event.id), [900001, 900002]);
  });

  test('a malformed event is skipped and counted without dropping the feed; closed events are left out', async () => {
    const { traffic } = fixtureTraffic();
    const result = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ limit: 50 }));
    assert.equal(result.skipped_malformed, 1);
    assert.equal(result.active_total, 6);
    assert.deepEqual(result.events.map((event) => event.id).sort(), [26267, 28695, 30520, 900001, 900002, 900005]);
  });

  test('an event published without coordinates is listed city-wide but not in a distance search', async () => {
    const { traffic } = fixtureTraffic();
    const all = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ limit: 50 }));
    const unplaced = all.events.find((event) => event.id === 900005);
    assert.deepEqual([unplaced?.latitude, unplaced?.longitude, unplaced?.distance_m], [null, null, null]);
    const near = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ ...RIDEAU, radius_m: 50_000, limit: 50 }));
    assert.ok(!near.events.some((event) => event.id === 900005));
  });

  test('without a location, the highest priority comes first; type filters', async () => {
    const { traffic } = fixtureTraffic();
    const all = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({}));
    assert.equal(all.events[0]?.priority, 'HIGH');
    const incidents = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ type: 'INCIDENT' }));
    assert.deepEqual(incidents.events.map((event) => event.type), ['INCIDENT']);
  });

  test('converts City local times to ISO 8601 with the Ottawa offset', async () => {
    const { traffic } = fixtureTraffic();
    const result = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ limit: 50 }));
    const clare = result.events.find((event) => event.id === 26267);
    assert.deepEqual(clare?.schedule, [{ start: '2026-03-23T06:00-04:00', end: '2026-12-18T19:00-05:00' }]);
  });

  test('French requests the French feed', async () => {
    const french = structuredClone(readFixture('events.json'));
    const { traffic, requested } = fixtureTraffic({
      'events-fr': { events: [{ ...firstEvent(french), headline: 'Clare entre Churchill et Kirkwood' }] },
    });
    const result = await roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ language: 'fr' }));
    assert.equal(result.events[0]?.headline, 'Clare entre Churchill et Kirkwood');
    assert.ok(requested.every((url) => url.endsWith('accept-language=fr')));
  });

  test('reuses the feed for about a minute, then refetches', async () => {
    const { traffic, requested, advance } = fixtureTraffic();
    const run = () => roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({}));
    await run();
    advance(30_000);
    await run();
    assert.equal(requested.length, 1);
    advance(31_000);
    await run();
    assert.equal(requested.length, 2);
  });

  test('an unreachable feed is an UPSTREAM_UNAVAILABLE error', async () => {
    const traffic = createTrafficFeeds(async () => {
      throw new Error('ECONNREFUSED');
    });
    await rejectsWith(roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({})), 'UPSTREAM_UNAVAILABLE');
  });

  test('location input must be a stop code or a full point', async () => {
    const { traffic } = fixtureTraffic();
    await rejectsWith(roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ stop_code: '3009', ...RIDEAU })), 'INVALID_INPUT');
    await rejectsWith(roadEvents({ schedule, traffic, now: NOW }, roadEventsInput.parse({ latitude: 45.4 })), 'INVALID_INPUT');
  });

  test('works without a schedule database when given a point, and names the build command for a stop code', async () => {
    const { traffic } = fixtureTraffic();
    const result = await roadEvents({ schedule: null, traffic, now: NOW }, roadEventsInput.parse({ ...RIDEAU, radius_m: 1000 }));
    assert.equal(result.events.length, 2);
    await rejectsWith(roadEvents({ schedule: null, traffic, now: NOW }, roadEventsInput.parse({ stop_code: '3009' })), 'NO_DATABASE');
  });
});

describe('park_and_ride', () => {
  test('nearest lot first, and says occupancy is unknown', async () => {
    const { traffic } = fixtureTraffic();
    const result = await parkAndRide({ schedule: null, traffic }, parkAndRideInput.parse({ ...BASELINE, limit: 2 }));
    assert.deepEqual(result.lots.map((lot) => lot.name), ['Baseline', 'Fallowfield']);
    assert.equal(result.lots[0]?.capacity, 261);
    assert.equal(result.occupancy, 'unknown');
    assert.match(result.note, /no live occupancy/);
  });

  test('French picks French details and links', async () => {
    const { traffic } = fixtureTraffic();
    const result = await parkAndRide({ schedule: null, traffic }, parkAndRideInput.parse({ ...BASELINE, language: 'fr', limit: 1 }));
    assert.match(result.lots[0]?.details ?? '', /Le parc-o-bus Baseline/);
    assert.match(result.lots[0]?.link ?? '', /\/fr\//);
  });

  test('without a location, lists lots by name', async () => {
    const { traffic } = fixtureTraffic();
    const result = await parkAndRide({ schedule: null, traffic }, parkAndRideInput.parse({}));
    assert.deepEqual(result.lots.map((lot) => lot.name), ['Baseline', 'Fallowfield', 'Strandherd', 'Terry Fox']);
    assert.equal(result.origin, null);
  });

  test('reuses the lot list for an hour', async () => {
    const { traffic, requested, advance } = fixtureTraffic();
    await parkAndRide({ schedule: null, traffic }, parkAndRideInput.parse({}));
    advance(59 * 60_000);
    await parkAndRide({ schedule: null, traffic }, parkAndRideInput.parse({}));
    assert.equal(requested.length, 1);
  });
});

function firstEvent(feed: unknown): object {
  if (typeof feed !== 'object' || feed === null || !('events' in feed) || !Array.isArray(feed.events)) {
    throw new Error('fixture has no events');
  }
  const [event]: unknown[] = feed.events;
  if (typeof event !== 'object' || event === null) throw new Error('fixture has no events');
  return event;
}
