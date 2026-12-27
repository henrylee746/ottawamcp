import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import { extraDestination } from '../src/live/extra-destination.ts';
import { ownExtras } from '../src/live/own-trip.ts';
import { createLiveFeed, mergeLiveFeeds } from '../src/live/live-feed.ts';
import { createStoLiveFeed, stoRequestUrl } from '../src/live/sto-feed.ts';
import { liveFeedBytes, unix, vehicleFeedBytes } from './live-feed-bytes.ts';
import { NO_SERVICE_ALERTS, type ServiceAlerts } from '../src/live/service-alerts.ts';
import { importGtfs } from '../src/schedule/import.ts';
import { openSchedule, type Schedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';
import { isStopCode } from '../src/schedule/stop-code.ts';
import { commuteAdvice, commuteAdviceInput, commuteAdviceOutput, commuteAdviceText } from '../src/tools/commute-advice.ts';
import { liveBuses, liveBusesInput, liveBusesOutput } from '../src/tools/live-buses.ts';
import { nextDepartures, nextDeparturesInput } from '../src/tools/next-departures.ts';
import { routeSchedule, routeScheduleInput, routeScheduleText } from '../src/tools/route-schedule.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { FIXTURES } from './helpers.ts';

// The STO fixture reuses OC Transpo's stop id RA, stop codes 1234 and 3009, trip id wk-0800 and service WK,
// which STO runs on 2027-03-10 while OC Transpo does not.
const OC = { agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) } as const;
const STO = { agency: 'sto', source: directorySource(join(FIXTURES, 'sto-gtfs')) } as const;

async function scheduleOf(feeds: Parameters<typeof importGtfs>[0]): Promise<Schedule> {
  const path = join(mkdtempSync(join(tmpdir(), 'ottawamcp-sto-')), 'gtfs.sqlite');
  await importGtfs(feeds, path);
  const schedule = openSchedule(path);
  if (!schedule) throw new Error('database was not built');
  return schedule;
}

function departuresAt(schedule: Schedule, code: string, date: string) {
  assert.ok(isStopCode(code));
  return schedule
    .departures({ code, serviceDate: Temporal.PlainDate.from(date), fromSecs: 0, limit: 50, route: null })
    .map(({ secs, route, headsign }) => `${secs} ${route} ${headsign}`);
}

test("adding STO leaves OC Transpo's stop codes, departures and trip ids as they were", async () => {
  const ocOnly = await scheduleOf([OC]);
  const both = await scheduleOf([OC, STO]);

  assert.deepEqual(both.stops, ocOnly.stops);
  for (const code of ['3009', '1234']) {
    for (const date of ['2027-03-09', '2027-03-10']) {
      assert.deepEqual(departuresAt(both, code, date), departuresAt(ocOnly, code, date), `${code} on ${date}`);
    }
  }
  assert.equal(both.headsign('wk-0800'), 'Barrhaven Centre');
  assert.equal(both.headsign('sto:wk-0800'), 'Gatineau');
});

test('plans a trip that changes from the O-Train to an STO bus a short walk away', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30-05:00');
  const input = commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } });
  const { result } = await commuteAdvice({ schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now }, input);
  const advice = commuteAdviceOutput.parse(result);

  const legs = advice.options[0]?.legs.map((leg) =>
    leg.kind === 'walk' || leg.kind === 'bike'
      ? leg.kind
      : `${leg.agency} ${leg.route} ${leg.trip_id} ${leg.from.stop_code ?? '-'} ${leg.from.name} ${leg.depart.slice(11, 16)}` +
        ` - ${leg.to.stop_code ?? '-'} ${leg.to.name} ${leg.arrive.slice(11, 16)}`,
  );
  assert.deepEqual(legs, [
    'oc-transpo 1 20270309:wk-0805 3009 RIDEAU 08:05 - 1234 BANK / RIDEAU 08:15',
    'walk',
    'sto 15 20270309:sto:wk-0800 - BANK/SOMERSET 08:20 - - PORTAGE/LAURIER 08:35',
    'walk',
  ]);
  assert.match(commuteAdviceText(advice), /08:20 STO Route 15 to Gatineau from BANK\/SOMERSET, off at PORTAGE\/LAURIER 08:35/);
  assert.match(advice.notes.join('\n'), /Société de transport de l'Outaouais \(STO\)/);
});

test('leaving out STO leaves out the STO ride', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30-05:00');
  const rides = async (exclude: string[]) => {
    const input = commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 }, exclude });
    const { result } = await commuteAdvice({ schedule, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now }, input);
    const advice = commuteAdviceOutput.parse(result);
    return advice.options.flatMap((option) => option.legs.flatMap((leg) => (leg.kind === 'ride' ? [`${leg.agency} ${leg.route}`] : [])));
  };
  assert.ok((await rides([])).some((ride) => ride.startsWith('sto ')));
  assert.deepEqual(
    (await rides(['sto'])).filter((ride) => ride.startsWith('sto ')),
    [],
  );
});

test('route_schedule answers for an STO route only when asked for agency sto, with STO stops and credit', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const now = Temporal.Instant.from('2027-03-09T07:30-05:00');
  const day = (input: Record<string, unknown>) => routeSchedule({ schedule, now }, routeScheduleInput.parse(input)).result;
  const result = day({ route: '15', agency: 'sto' });
  assert.deepEqual(result.directions, [
    { headsign: 'Gatineau', from: { name: 'BANK/SOMERSET', stop_code: null }, to: { name: 'PORTAGE/LAURIER', stop_code: null }, times: ['08:20'] },
  ]);
  assert.match(result.note, /Société de transport de l'Outaouais \(STO\)/);
  assert.match(routeScheduleText(result), /^STO Route 15, DES ÉRABLES, 2027-03-09:\nToward Gatineau, BANK\/SOMERSET to PORTAGE\/LAURIER: 08:20/);
  assert.throws(() => day({ route: '15' }), (error) => error instanceof ToolError && error.code === 'UNKNOWN_ROUTE');
});

test('an STO live update uses the timetable trip id, even when OC Transpo has no key', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30:00-05:00');
  const bytes = liveFeedBytes('07:30', [{ trip: 'wk-0800', calls: [{ sequence: 1, arrive: '08:28' }] }]);
  const sto = createStoLiveFeed(undefined, async () => bytes, () => unix('07:30') * 1000);
  const live = mergeLiveFeeds([createLiveFeed(undefined), sto]);
  const input = commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } });
  const { result } = await commuteAdvice({ schedule, live, alerts: NO_SERVICE_ALERTS, traffic, now }, input);
  const advice = commuteAdviceOutput.parse(result);
  const stoRide = advice.options[0]?.legs.find((leg) => leg.kind === 'ride' && leg.agency === 'sto');
  assert.equal(stoRide && stoRide.kind === 'ride' ? stoRide.depart.slice(11, 16) : '', '08:28');
  assert.equal(stoRide && stoRide.kind === 'ride' ? stoRide.status : '', 'predicted');
});

test('an STO live update uses the timetable trip id and stop id when start_date and stop_sequence are omitted', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30:00-05:00');
  const bytes = liveFeedBytes('07:30', [{ trip: 'wk-0800', date: '', calls: [{ stop: 'RA', arrive: '08:26' }] }]);
  const sto = createStoLiveFeed(undefined, async () => bytes, () => unix('07:30') * 1000);
  const live = mergeLiveFeeds([createLiveFeed(undefined), sto]);
  const input = commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } });
  const { result } = await commuteAdvice({ schedule, live, alerts: NO_SERVICE_ALERTS, traffic, now }, input);
  const advice = commuteAdviceOutput.parse(result);
  const stoRide = advice.options[0]?.legs.find((leg) => leg.kind === 'ride' && leg.agency === 'sto');
  assert.equal(stoRide && stoRide.kind === 'ride' ? stoRide.depart.slice(11, 16) : '', '08:26');
  assert.equal(stoRide && stoRide.kind === 'ride' ? stoRide.status : '', 'predicted');
});

test('an STO live vehicle position is prefixed, fills a missing start_date, and returns STO credit', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const bytes = vehicleFeedBytes('07:30', [
    { trip: 'wk-0800', date: '', route: '15', number: '8412', latitude: 45.429, longitude: -75.718, bearing: 90, seen: '07:29' },
  ]);
  const requested: string[] = [];
  const sto = createStoLiveFeed(
    undefined,
    async (file) => {
      requested.push(file);
      return bytes;
    },
    () => unix('07:30') * 1000,
  );
  const reading = await sto.buses();
  assert.deepEqual(requested, ['vehicule']);
  assert.equal(reading.status, 'checked');
  const result = liveBusesOutput.parse(liveBuses({ schedule, live: reading }, liveBusesInput.parse({ trip_ids: ['20270309:sto:wk-0800'] })));
  assert.equal(result.total, 1);
  assert.equal(result.buses[0]?.trip_id, '20270309:sto:wk-0800');
  assert.equal(result.buses[0]?.bus_number, '8412');
  assert.equal(result.buses[0]?.route, '15');
  assert.equal(result.buses[0]?.headsign, 'Gatineau');
  assert.match(result.sto_credit ?? '', /Société de transport de l'Outaouais \(STO\)/);
});

test('an STO bus or cancellation on another route leaves the timetable trip with its id alone', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const clock = () => unix('07:30') * 1000;
  const busOn = async (route: string) => {
    const bytes = vehicleFeedBytes('07:30', [{ trip: 'wk-0800', date: '', route, number: '8412', latitude: 45.429, longitude: -75.718, seen: '07:29' }]);
    const live = await createStoLiveFeed(undefined, async () => bytes, clock).buses();
    return liveBuses({ schedule, live }, liveBusesInput.parse({})).buses.map((bus) => [bus.trip_id, bus.route, bus.headsign]);
  };
  assert.deepEqual(await busOn('15'), [['20270309:sto:wk-0800', '15', 'Gatineau']]);
  assert.deepEqual(await busOn('16'), [['20270309:sto:wk-0800@16', '16', null]]);

  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30:00-05:00');
  const input = commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } });
  const ridesWk0800 = async (route: string) => {
    const bytes = liveFeedBytes('07:30', [{ trip: 'wk-0800', date: '', route, cancelled: true }]);
    const { result } = await commuteAdvice({ schedule, live: createStoLiveFeed(undefined, async () => bytes, clock), alerts: NO_SERVICE_ALERTS, traffic, now }, input);
    return result.options.some((option) => option.legs.some((leg) => leg.kind === 'ride' && leg.trip_id === '20270309:sto:wk-0800'));
  };
  assert.equal(await ridesWk0800('15'), false);
  assert.equal(await ridesWk0800('16'), true);
});

test('the STO download signs the private key and does not send it', () => {
  const secret = 'test-private-key';
  const url = new URL(stoRequestUrl('trip', 'public-test-key', secret, new Date('2019-12-04T19:18:45Z')));
  const hash = createHash('sha256').update(`${secret}20191204T1918Z`).digest('hex').toUpperCase();
  assert.equal(`${url.origin}${url.pathname}`, 'https://gtfs.sto.ca/download.php');
  assert.equal(url.searchParams.get('file'), 'trip');
  assert.equal(url.searchParams.get('key'), 'PUBLIC-TEST-KEY');
  assert.equal(url.searchParams.get('hash'), hash);
  assert.equal(url.searchParams.has('stream'), false);
  assert.equal(url.href.includes(secret), false);
});

test('after-midnight STO trips resolve to yesterday service day for updates and vehicle positions', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-sto-night-'));
  writeFileSync(join(dir, 'agency.txt'), 'agency_id,agency_name,agency_url,agency_timezone\nSTO,STO,https://sto.ca,America/Toronto\n');
  writeFileSync(
    join(dir, 'stops.txt'),
    [
      'stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code,wheelchair_boarding',
      'S1,,NIGHT START,45.4292,-75.7185,0,,,1',
      'S2,,NIGHT END,45.4562,-75.7185,0,,,1',
    ].join('\n'),
  );
  writeFileSync(join(dir, 'routes.txt'), 'route_id,route_short_name,route_long_name,route_type\n15,15,Gatineau,3\n');
  writeFileSync(
    join(dir, 'calendar.txt'),
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20270301,20270331\n',
  );
  writeFileSync(join(dir, 'trips.txt'), 'route_id,service_id,trip_id,trip_headsign,wheelchair_accessible\n15,WK,night-trip,Gatineau,1\n');
  writeFileSync(
    join(dir, 'stop_times.txt'),
    [
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type',
      'night-trip,24:20:00,24:20:00,S1,1,0,0',
      'night-trip,24:35:00,24:35:00,S2,2,0,0',
    ].join('\n'),
  );
  const schedule = await scheduleOf([OC, { agency: 'sto', source: directorySource(dir) }]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  // 2027-03-10 00:10 Ottawa time (EST, before 2027-03-14 spring-forward): yesterday's service day is 2027-03-09.
  const nowSec = Temporal.Instant.from('2027-03-10T00:10:00-05:00').epochMilliseconds / 1000;
  const now = Temporal.Instant.fromEpochMilliseconds(nowSec * 1000);
  const tripBytes = liveFeedBytes('00:10', [{ trip: 'night-trip', date: '', calls: [{ stop: 'S1', arrive: '00:26' }] }], '2027-03-10');
  const stoTrips = createStoLiveFeed(undefined, async () => tripBytes, () => nowSec * 1000);
  const live = mergeLiveFeeds([createLiveFeed(undefined), stoTrips]);
  const advice = commuteAdviceOutput.parse(
    (
      await commuteAdvice(
        { schedule, live, alerts: NO_SERVICE_ALERTS, traffic, now },
        commuteAdviceInput.parse({
          from: { latitude: 45.4292, longitude: -75.7185 },
          to: { latitude: 45.4562, longitude: -75.7185 },
        }),
      )
    ).result,
  );
  const ride = advice.options[0]?.legs.find((leg) => leg.kind === 'ride');
  assert.ok(ride && ride.kind === 'ride');
  assert.equal(ride.trip_id, '20270309:sto:night-trip');
  assert.equal(ride.status, 'predicted');
  assert.equal(ride.depart.slice(11, 16), '00:26');

  // VehiclePositions feed with omitted start_date at 00:10 on 2027-03-10 must also resolve to 20270309.
  const seenEpoch = Temporal.Instant.from('2027-03-10T00:09:00-05:00').epochMilliseconds / 1000;
  const directBuses = {
    status: 'checked' as const,
    feed: {
      at: nowSec,
      buses: [
        {
          trip: { liveId: 'sto:night-trip', date: 0, route: '15', relationship: 0 },
          number: '8499',
          location: { lat: 45.4292, lon: -75.7185 },
          bearing: 90,
          seenAt: seenEpoch,
        },
      ],
    },
  };
  const buses = liveBusesOutput.parse(liveBuses({ schedule, live: directBuses }, liveBusesInput.parse({ trip_ids: ['20270309:sto:night-trip'] })));
  assert.equal(buses.total, 1);
  assert.equal(buses.buses[0]?.trip_id, '20270309:sto:night-trip');
  schedule.close();
});

test('does not attach OC Transpo service alerts to STO legs', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const traffic = createTrafficFeeds(async () => ({ events: [] }));
  const now = Temporal.Instant.from('2027-03-09T07:30:00-05:00');
  const alerts: ServiceAlerts = {
    at: unix('07:30'),
    alerts: [
      {
        id: '999',
        kind: 'service',
        header: 'OC Transpo Route 15 detour',
        description: 'Detour on OC Transpo route 15.',
        routes: ['15'],
        stops: [],
        stations: [],
        published: unix('07:00'),
        url: 'https://www.octranspo.com/en/alerts/999',
      },
    ],
  };
  const advice = commuteAdviceOutput.parse(
    (
      await commuteAdvice(
        { schedule, live: createLiveFeed(undefined), alerts: { alerts: async () => ({ status: 'checked', feed: alerts }) }, traffic, now },
        commuteAdviceInput.parse({ from: { stop_code: '3009' }, to: { latitude: 45.4292, longitude: -75.7185 } }),
      )
    ).result,
  );
  const stoRide = advice.options[0]?.legs.find((leg) => leg.kind === 'ride' && leg.agency === 'sto');
  assert.ok(stoRide && stoRide.kind === 'ride');
  assert.deepEqual(stoRide.service_alerts, []);
  schedule.close();
});

test('STO extra trips do not leak into OC Transpo next_departures and extraDestination scopes stop names by agency', async () => {
  const schedule = await scheduleOf([OC, STO]);
  const at = unix('07:30');
  const stoExtra = {
    trip: { liveId: 'sto:-900', date: 20270309, route: '15', relationship: 8 },
    calls: [{ stop: 'RA', at: unix('08:10') }],
  };
  const ocExtra = {
    trip: { liveId: '-900', date: 20270309, route: '1', relationship: 8 },
    calls: [{ stop: 'RA', at: unix('08:10') }],
  };
  assert.equal(extraDestination(schedule, ownExtras(schedule, [stoExtra]), 'sto:-900'), 'BANK/SOMERSET');
  assert.equal(extraDestination(schedule, ownExtras(schedule, [ocExtra]), '-900'), 'RIDEAU A');

  const departures = nextDepartures(
    {
      schedule,
      live: { status: 'checked', feed: { at, byDate: new Map(), extras: [stoExtra] } },
      buses: {
        status: 'checked',
        feed: {
          at,
          buses: [{ trip: stoExtra.trip, number: '8400', location: { lat: 45.429, lon: -75.718 }, bearing: 0, seenAt: at - 30 }],
        },
      },
      alerts: { status: 'unavailable', reason: 'off' },
      now: Temporal.Instant.fromEpochMilliseconds(at * 1000),
    },
    nextDeparturesInput.parse({ stop_code: '3009', limit: 10 }),
  );
  assert.equal(departures.departures.some((d) => d.trip_id.includes('sto:')), false);
  schedule.close();
});

test('STO caches bus positions for 15 seconds while trip updates stay cached for 30 seconds', async () => {
  let nowMs = unix('07:30') * 1000;
  const calls: string[] = [];
  const tripsBytes = liveFeedBytes('07:30', []);
  const busBytes = vehicleFeedBytes('07:30', []);
  const sto = createStoLiveFeed(
    undefined,
    async (file) => {
      calls.push(file);
      return file === 'trip' ? tripsBytes : busBytes;
    },
    () => nowMs,
  );

  await Promise.all([sto.trips(), sto.buses()]);
  assert.deepEqual(calls.sort(), ['trip', 'vehicule']);

  nowMs += 14_999;
  calls.length = 0;
  await Promise.all([sto.trips(), sto.buses()]);
  assert.deepEqual(calls, []);

  nowMs += 1;
  await Promise.all([sto.trips(), sto.buses()]);
  assert.deepEqual(calls, ['vehicule']);

  nowMs += 15_000;
  calls.length = 0;
  await Promise.all([sto.trips(), sto.buses()]);
  assert.deepEqual(calls.sort(), ['trip', 'vehicule']);
});
