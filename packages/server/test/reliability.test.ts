import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { createStoLiveFeed } from '../src/live/sto-feed.ts';
import { readTripUpdates } from '../src/live/trip-updates.ts';
import {
  createReliabilityHistory,
  DAY_TYPES,
  type DayType,
  dayTypeOf,
  type Observation,
  packObservations,
  type ReliabilityHistory,
  unpackObservations,
} from '../src/reliability/history.ts';
import {
  DAILY_CSV_HEADER,
  dailyReliabilityCsv,
  exportFileName,
  formatGtfsDate,
  parseIsoDate,
  pruneDailyExports,
  writeDailyReliabilityExport,
} from '../src/reliability/export.ts';
import { createRecorder, createReliabilityRecorder, reliabilityConfig, reliabilityExportDir, startReliability } from '../src/reliability/recorder.ts';
import { ToolError } from '../src/errors.ts';
import { remoteReliabilityUrl } from '../src/reliability/remote.ts';
import { MIN_DAYS, MIN_OBSERVATIONS, MIN_TRIPS, summariseDelays } from '../src/reliability/stats.ts';
import type { Schedule, TripTimes } from '../src/schedule/schedule.ts';
import { StopCodeSchema } from '../src/schedule/stop-code.ts';
import { createServerFactory } from '../src/server.ts';
import {
  reliability,
  reliabilityAnswer,
  reliabilityDescription,
  reliabilityGrid,
  reliabilityGridInput,
  reliabilityGridOutput,
  reliabilityInput,
  reliabilityOutput,
  reliabilityRoutes,
  reliabilityRoutesOutput,
  reliabilityText,
} from '../src/tools/reliability.ts';
import { reliabilityRemoteUrl } from '../src/reliability/remote.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { buildFixtureDb, fixtureSchedule } from './helpers.ts';
import { liveFeedBytes, type Update } from './live-feed-bytes.ts';

const tempFile = (name = 'reliability.sqlite') => join(mkdtempSync(join(tmpdir(), 'ottawamcp-reliability-')), name);
const historyAt = (path: string) => createReliabilityHistory(path, { write: true });
const NOW = Temporal.Instant.from('2027-03-09T13:00:00Z');

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

/** The live feed as it stood at `madeAt` on 2027-03-09. Route 95's trip wk-0800 is at stop 3009 (sequence 1) at 08:00 and stop 1234 (sequence 2) at 08:10. */
const feedAt = (madeAt: string, updates: readonly Update[]) => readTripUpdates(liveFeedBytes(madeAt, updates));
const bus = (calls: NonNullable<Update['calls']>, trip = 'wk-0800'): Update => ({ trip, calls });

function recordedDelays(history: ReliabilityHistory, stop: string | null = null) {
  return history.delays({ route: '95', stop, dayType: null, hour: null }).delays.sort((a, b) => a - b);
}

describe('recording', () => {
  test('a trip and stop is recorded once, from the last prediction before the bus passed', () => {
    const history = historyAt(tempFile());
    const recorder = createRecorder({ history });
    const observe = (madeAt: string, calls: NonNullable<Update['calls']>) => recorder.observe(feedAt(madeAt, [bus(calls)]), schedule, NOW);

    // Five, four and three minutes before stop 3009's 08:00 time, the feed moves the prediction from 2 to 4 minutes late.
    observe('07:57', [{ sequence: 1, depart: '08:02' }, { sequence: 2, arrive: '08:12' }]);
    observe('08:00', [{ sequence: 1, depart: '08:03' }, { sequence: 2, arrive: '08:13' }]);
    observe('08:01:30', [{ sequence: 1, depart: '08:04' }, { sequence: 2, arrive: '08:14' }]);
    assert.deepEqual(recordedDelays(history), [], 'nothing is recorded while the bus is still ahead');
    // The bus has passed stop 3009, which the feed no longer lists.
    observe('08:05', [{ sequence: 2, arrive: '08:14' }]);
    assert.deepEqual(recordedDelays(history), [240]);
    // More checks, and a recorder started later that sees the stop listed again, add nothing.
    observe('08:05:30', [{ sequence: 2, arrive: '08:14' }]);
    const restarted = createRecorder({ history });
    restarted.observe(feedAt('08:02', [bus([{ sequence: 1, depart: '08:04' }, { sequence: 2, arrive: '08:14' }])]), schedule, NOW);
    restarted.observe(feedAt('08:05', [bus([{ sequence: 2, arrive: '08:14' }])]), schedule, NOW);
    assert.deepEqual(recordedDelays(history, '3009'), [240]);
    // The bus is last seen 90 seconds before stop 1234 and leaves the feed with its trip: that is the last prediction, 4 minutes late.
    observe('08:12:30', [{ sequence: 2, arrive: '08:14' }]);
    recorder.observe(feedAt('08:20', []), schedule, NOW);
    assert.deepEqual(recordedDelays(history, '1234'), [240]);
    assert.deepEqual(recordedDelays(history), [240, 240]);
    const health = recorder.health(NOW);
    assert.equal(health.observationsLastHour, 2);
    assert.equal(health.finishedWithObservationShare, 1);
  });

  test('health counts trips being tracked before they finish', () => {
    const history = historyAt(tempFile());
    const recorder = createRecorder({ history });
    recorder.observe(feedAt('07:57', [bus([{ sequence: 1, depart: '08:02' }, { sequence: 2, arrive: '08:12' }])]), schedule, NOW);
    assert.equal(recorder.health(NOW).tripsTracked, 1);
    assert.equal(recorder.health(NOW).observationsLastHour, 0);
    assert.equal(recorder.health(NOW).finishedWithObservationShare, null);
  });

  test('a stop that leaves the feed while the bus was still far away is not a passage', () => {
    const history = historyAt(tempFile());
    const recorder = createRecorder({ history });
    recorder.observe(feedAt('07:55', [bus([{ sequence: 1, depart: '08:02' }])]), schedule, NOW);
    // Gone from the feed 7 minutes before it was due: the trip was dropped, not driven.
    recorder.observe(feedAt('07:56', []), schedule, NOW);
    recorder.observe(feedAt('07:57', [bus([{ sequence: 1, depart: '08:03' }])]), schedule, NOW);
    recorder.observe(feedAt('07:58', [{ trip: 'wk-0800', cancelled: true }]), schedule, NOW);
    assert.deepEqual(recordedDelays(history), []);
    assert.deepEqual(history.cancellations({ route: '95', dayType: null }), [{ agency: 'oc-transpo', route: '95', date: 20270309, trip: 'wk-0800', start: 28_800 }]);
  });

  test('a live trip on another route is neither a passage nor a cancellation of the timetable trip with its id', () => {
    for (const [route, recorded] of [['95', 1], ['7', 0]] as const) {
      const history = historyAt(tempFile());
      const recorder = createRecorder({ history });
      recorder.observe(feedAt('07:59', [{ ...bus([{ sequence: 1, depart: '08:00' }]), route }]), schedule, NOW);
      recorder.observe(feedAt('08:01', []), schedule, NOW);
      recorder.observe(feedAt('08:02', [{ trip: 'wk-0800', route, cancelled: true }]), schedule, NOW);
      assert.equal(recordedDelays(history).length, recorded);
      assert.equal(history.cancellations({ route: '95', dayType: null }).length, recorded);
    }
  });

  test('a bus that has not started is never early, and a delay beyond 3 hours is a feed fault', () => {
    const history = historyAt(tempFile());
    const recorder = createRecorder({ history });
    // The feed counts a bus waiting at its first stop as leaving 5 minutes early. It has not left, so it is on time.
    recorder.observe(feedAt('07:56', [bus([{ sequence: 1, depart: '07:55' }])]), schedule, NOW);
    recorder.observe(feedAt('07:57', []), schedule, NOW);
    // Due at 11:35 for a 08:10 stop is 3 hours 25 minutes late, which no bus is.
    recorder.observe(feedAt('11:30', [bus([{ sequence: 2, arrive: '11:35' }])]), schedule, NOW);
    recorder.observe(feedAt('11:40', []), schedule, NOW);
    assert.deepEqual(recordedDelays(history), [0]);
  });

  test('only bus trips with a stop key are recorded, and the timetable is asked only about trips with a stop due soon', () => {
    const history = historyAt(tempFile());
    const asked: string[] = [];
    const call = (stop: string | null, stopId?: string) => ({ stop, stopId, arrive: 28_800, depart: 28_800 });
    const source = {
      timezone: 'America/Toronto',
      tripTimes: (id: string) => {
        asked.push(id);
        const sto = id === 'sto:1';
        return { route: sto ? '20' : '95', agency: sto ? 'sto' : 'oc-transpo', mode: 'bus', start: 28_800, calls: new Map([[1, call(sto ? null : null, sto ? 'STO_A' : 'OC_A')]]) } as TripTimes;
      },
    };
    const recorder = createRecorder({ history });
    const calls = [{ sequence: 1, depart: '08:01' }];
    for (const madeAt of ['07:58', '07:59']) recorder.observe(feedAt(madeAt, [bus(calls, 'sto:1'), bus(calls, 'no-code'), bus([{ sequence: 1, depart: '09:30' }], 'far')]), source, NOW);
    recorder.observe(feedAt('08:03', []), source, NOW);
    assert.deepEqual(asked.sort(), ['no-code', 'sto:1']);
    assert.deepEqual(history.delays({ agency: 'oc-transpo', route: '95', stop: null, dayType: null, hour: null }).delays, []);
    assert.deepEqual(history.delays({ agency: 'sto', route: '20', stop: 'STO_A', dayType: null, hour: null }).delays, [60]);
  });

  test('an STO stop is recorded once its time is past, though the feed goes on listing it', () => {
    const history = historyAt(tempFile());
    const source = {
      timezone: 'America/Toronto',
      tripTimes: () => ({
        route: '20',
        agency: 'sto',
        mode: 'bus',
        start: 28_800,
        calls: new Map([
          [1, { stop: null, stopId: 'A', arrive: 28_800, depart: 28_800 }],
          [2, { stop: null, stopId: 'B', arrive: 29_400, depart: 29_400 }],
        ]),
      }) as TripTimes,
    };
    const recorder = createRecorder({ history });
    const observe = (madeAt: string, first: string, second: string) =>
      recorder.observe(feedAt(madeAt, [bus([{ sequence: 1, depart: first }, { sequence: 2, arrive: second }], 'sto:1')]), source, NOW);
    const delays = () => history.delays({ agency: 'sto', route: '20', stop: null, dayType: null, hour: null }).delays.sort((a, b) => a - b);

    observe('07:59', '07:59', '08:12');
    assert.deepEqual(delays(), [], 'a trip that has not started has passed nothing');
    observe('08:03', '08:01', '08:12');
    assert.deepEqual(delays(), [60]);
    observe('08:03:30', '08:01', '08:12');
    assert.equal(recorder.health(NOW).observationsLastHour, 1);
    // Half an hour on, STO still lists both stops.
    observe('08:12', '08:01', '08:12');
    observe('08:40', '08:01', '08:12');
    assert.deepEqual(delays(), [60, 120]);
    recorder.observe(feedAt('08:41', []), source, NOW);
    const health = recorder.health(NOW);
    assert.equal(health.observationsLastHour, 2);
    assert.equal(health.finishedWithObservationShare, 1);
  });

  test('records STO trips with omitted start_date and stop_sequence, including after-midnight trips', async () => {
    const { importGtfs } = await import('../src/schedule/import.ts');
    const { openSchedule } = await import('../src/schedule/schedule.ts');
    const { directorySource } = await import('../src/schedule/sources.ts');
    const { FIXTURES } = await import('./helpers.ts');
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-sto-rec-'));
    writeFileSync(join(dir, 'agency.txt'), 'agency_id,agency_name,agency_url,agency_timezone\nSTO,STO,https://sto.ca,America/Toronto\n');
    writeFileSync(
      join(dir, 'stops.txt'),
      [
        'stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type',
        'S1,1111,NIGHT START,45.4292,-75.7185,0',
        'S2,2222,NIGHT END,45.4562,-75.7185,0',
      ].join('\n'),
    );
    writeFileSync(join(dir, 'routes.txt'), 'route_id,route_short_name,route_long_name,route_type\n15,15,Gatineau,3\n');
    writeFileSync(
      join(dir, 'calendar.txt'),
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20270301,20270331\n',
    );
    writeFileSync(join(dir, 'trips.txt'), 'route_id,service_id,trip_id,trip_headsign\n15,WK,night-trip,Gatineau\n');
    writeFileSync(
      join(dir, 'stop_times.txt'),
      [
        'trip_id,arrival_time,departure_time,stop_id,stop_sequence',
        'night-trip,24:20:00,24:20:00,S1,1',
        'night-trip,24:35:00,24:35:00,S2,2',
      ].join('\n'),
    );
    const dbPath = join(mkdtempSync(join(tmpdir(), 'ottawamcp-sto-rec-db-')), 'gtfs.sqlite');
    await importGtfs(
      [
        { agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) },
        { agency: 'sto', source: directorySource(dir) },
      ],
      dbPath,
    );
    const combined = openSchedule(dbPath)!;
    const history = historyAt(tempFile());
    try {
      const recorder = createRecorder({ history });
      const observeSto = async (isoDate: string, clock: string, updates: readonly Update[]) => {
        const atMs = Temporal.PlainDateTime.from(`${isoDate}T${clock}`).toZonedDateTime('America/Toronto').toInstant().epochMilliseconds;
        const bytes = liveFeedBytes(clock, updates, isoDate);
        const sto = createStoLiveFeed(undefined, async () => bytes, () => atMs);
        const reading = await sto.trips();
        assert.equal(reading.status, 'checked');
        recorder.observe(reading.feed, combined, Temporal.Instant.fromEpochMilliseconds(atMs));
      };
      // 2027-03-10 00:18 Ottawa time belongs to 2027-03-09 service day (24:20 scheduled departure).
      await observeSto('2027-03-10', '00:18', [{ trip: 'night-trip', date: '', calls: [{ stop: 'S1', arrive: '00:24' }, { stop: 'S2', arrive: '00:39' }] }]);
      await observeSto('2027-03-10', '00:22', [{ trip: 'night-trip', date: '', calls: [{ stop: 'S1', arrive: '00:24' }, { stop: 'S2', arrive: '00:39' }] }]);
      await observeSto('2027-03-10', '00:25', [{ trip: 'night-trip', date: '', calls: [{ stop: 'S2', arrive: '00:39' }] }]);
      await observeSto('2027-03-10', '00:37', [{ trip: 'night-trip', date: '', calls: [{ stop: 'S2', arrive: '00:39' }] }]);
      await observeSto('2027-03-10', '00:40', []);
      assert.deepEqual(history.delays({ agency: 'sto', route: '15', stop: null, dayType: 'weekday', hour: 0 }).delays.sort((a, b) => a - b), [240, 240]);
      assert.deepEqual(history.delays({ agency: 'sto', route: '15', stop: 'S1', dayType: 'weekday', hour: 0 }).delays, [240]);
      assert.deepEqual(history.delays({ agency: 'sto', route: '15', stop: 'S2', dayType: 'weekday', hour: 0 }).delays, [240]);
      assert.deepEqual(history.recordedDates(), [20270309]);

      // Undated and dated STO cancellations.
      await observeSto('2027-03-10', '00:10', [{ trip: 'night-trip', date: '', cancelled: true }]);
      await observeSto('2027-03-10', '00:10', [{ trip: 'night-trip', date: '20270309', cancelled: true }]);
      const cancels = history.cancellations({ agency: 'sto', route: '15', dayType: 'weekday' });
      assert.equal(cancels.length, 1);
      assert.equal(cancels[0]?.date, 20270309);
      assert.equal(cancels[0]?.trip, 'sto:night-trip');
      assert.equal(cancels[0]?.agency, 'sto');
    } finally {
      history.close();
      combined.close();
    }
  });

  test('one agency outage or error never finishes the other agency’s tracked trips', async () => {
    const history = historyAt(tempFile());
    const combined: Schedule = {
      ...schedule,
      tripTimes: (id) => {
        if (id === 'sto:wk-0800') {
          return {
            route: '15',
            agency: 'sto',
            mode: 'bus',
            start: 28_800,
            calls: new Map([[1, { stop: null, stopId: 'RA', arrive: 28_800, depart: 28_800 }]]),
          };
        }
        return schedule.tripTimes(id);
      },
    };
    let ocReading: () => Promise<{ status: 'checked'; feed: ReturnType<typeof feedAt> } | { status: 'unavailable'; reason: string }> = async () => ({
      status: 'checked',
      feed: feedAt('07:59', [bus([{ sequence: 1, depart: '08:02' }])]),
    });
    let stoReading: () => Promise<{ status: 'checked'; feed: ReturnType<typeof feedAt> } | { status: 'unavailable'; reason: string }> = async () => ({
      status: 'checked',
      feed: feedAt('07:59', [bus([{ sequence: 1, depart: '08:02' }], 'sto:wk-0800')]),
    });
    const logs: string[] = [];
    const recorder = createReliabilityRecorder({
      trips: [() => ocReading(), () => stoReading()],
      withSchedule: async (use) => use(combined),
      history,
      retentionDays: 90,
      log: (msg) => logs.push(msg),
    });

    await recorder.check();
    assert.equal(recorder.health().tripsTracked, 2);

    // STO goes down / throws while OC Transpo finishes its trip: STO trip stays tracked.
    ocReading = async () => ({ status: 'checked', feed: feedAt('08:05', []) });
    stoReading = async () => Promise.reject(new Error('sto timeout'));
    await recorder.check();
    assert.equal(recorder.health().tripsTracked, 1);
    assert.equal(logs.length, 1);
    assert.deepEqual(history.delays({ agency: 'oc-transpo', route: '95', stop: '3009', dayType: null, hour: null }).delays, [120]);
    assert.deepEqual(history.delays({ agency: 'sto', route: '15', stop: 'RA', dayType: null, hour: null }).delays, []);

    // STO unavailable also preserves its tracked trip.
    stoReading = async () => ({ status: 'unavailable', reason: 'no sto key' });
    await recorder.check();
    assert.equal(recorder.health().tripsTracked, 1);

    // STO recovers with a later prediction and then finishes: 08:04 -> +240s.
    stoReading = async () => ({ status: 'checked', feed: feedAt('08:02', [bus([{ sequence: 1, depart: '08:04' }], 'sto:wk-0800')]) });
    await recorder.check();
    stoReading = async () => ({ status: 'checked', feed: feedAt('08:06', []) });
    await recorder.check();
    assert.equal(recorder.health().tripsTracked, 0);
    assert.equal(recorder.health().finishedWithObservationShare, 1);
    assert.deepEqual(history.delays({ agency: 'sto', route: '15', stop: 'RA', dayType: null, hour: null }).delays, [240]);
    history.close();
  });

  test('every kind of failure in a check is logged once and never thrown', async () => {
    const messages: string[] = [];
    const log = (message: string) => messages.push(message);
    const history = historyAt(tempFile());
    const live = { status: 'checked', feed: feedAt('07:59', [bus([{ sequence: 1, depart: '08:01' }])]) } as const;
    const passed = { status: 'checked', feed: feedAt('08:05', [bus([{ sequence: 2, arrive: '08:14' }])]) } as const;
    let reading: () => Promise<typeof live | { status: 'unavailable'; reason: string }> = async () => live;
    const withSchedule = async <T>(use: (schedule: Schedule | null) => T | Promise<T>) => use(schedule);
    const check = createReliabilityRecorder({
      trips: () => reading(),
      withSchedule,
      history: { ...history, record: () => assert.fail('the file is read-only') },
      retentionDays: 90,
      log,
    });
    await check.check();
    reading = async () => passed;
    await check.check();
    await check.check();
    reading = async () => Promise.reject(new Error('feed fell over'));
    await check.check();
    reading = async () => ({ status: 'unavailable', reason: 'no key' });
    await check.check();
    assert.equal(messages.length, 2, 'the failing write is logged once, then the feed failure');
  });

  test('every timed check reads a new feed, not the copy the check before it cached', async (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    let elapsed = 0;
    let setup = 0;
    let checks = 0;
    let fetches = 0;
    const live = createLiveFeed(
      'key',
      async () => {
        fetches += 1;
        // Setting up a request takes a few ms, so the cache stamps the reading that long after the check began.
        setup = 5;
        return liveFeedBytes('08:00', []);
      },
      () => Date.parse('2027-03-09T13:00:00Z') + elapsed + setup,
    );
    const trips = () => {
      checks += 1;
      return live.trips();
    };
    const started = startReliability(
      { dbPath: await buildFixtureDb(), trips, enabledByDefault: true },
      { OTTAWA_RELIABILITY_DB: tempFile() },
    );
    t.after(() => started.stop());
    for (let second = 0; second < 600; second++) {
      elapsed += 1000;
      setup = 0;
      t.mock.timers.tick(1000);
      await new Promise((resolve) => setImmediate(resolve));
    }
    assert.ok(checks >= 15, `the timer ran ${checks} checks in 10 minutes`);
    assert.equal(fetches, checks);
  });

  test('history older than the retention is deleted', async () => {
    const history = historyAt(tempFile());
    const seed = (date: number, trip: string) => ({ route: '95', date, trip, observations: [{ sequence: 1, stop: '3009', scheduled: 28_800, delay: 60 }] });
    history.record([seed(20270101, 'a'), seed(20270206, 'b'), seed(20270207, 'c'), seed(20270308, 'd')], NOW);
    assert.equal(recordedDelays(history).length, 4);
    let clock = Date.parse('2027-03-09T13:00:00Z');
    const check = createReliabilityRecorder({
      trips: async () => ({ status: 'checked', feed: feedAt('08:00', []) }),
      withSchedule: async (use) => use(schedule),
      history,
      retentionDays: 30,
      clock: () => clock,
    });
    await check.check();
    // 30 days before 2027-03-09 is 2027-02-07: that day stays, the days before it go.
    assert.equal(recordedDelays(history).length, 2);
    history.record([seed(20270105, 'e')], NOW);
    clock += 3600_000;
    await check.check();
    assert.equal(recordedDelays(history).length, 3, 'pruning runs every few hours, not on every check');
    clock += 6 * 3600_000;
    await check.check();
    assert.equal(recordedDelays(history).length, 2);
  });
});

describe('the timetable', () => {
  test('gives a trip’s stops by sequence, with the stop code and times after the start of the service day', () => {
    const trip = schedule.tripTimes('wk-0800')!;
    assert.deepEqual([trip.route, trip.agency, trip.mode, trip.start], ['95', 'oc-transpo', 'bus', 28_800]);
    assert.deepEqual([...trip.calls], [
      [1, { stop: '3009', stopId: 'RA', arrive: 28_800, depart: 28_800 }],
      [2, { stop: '1234', stopId: 'BR', arrive: 29_400, depart: 29_400 }],
    ]);
    assert.equal(schedule.tripTimes('no-such-trip'), null);
    assert.equal(schedule.scheduledTrips({ route: '95', stop: null, serviceDate: Temporal.PlainDate.from('2027-03-09'), hour: null }), 4);
    assert.equal(schedule.scheduledTrips({ route: '95', stop: StopCodeSchema.parse('3009'), serviceDate: Temporal.PlainDate.from('2027-03-09'), hour: 8 }), 1);
  });

  test('counts scheduled trips by hour as scheduledTrips does for each hour', () => {
    for (const day of ['2027-03-09', '2027-03-13', '2027-03-14']) {
      for (const stop of [null, StopCodeSchema.parse('3009'), StopCodeSchema.parse('1234')]) {
        const query = { route: '95', stop, serviceDate: Temporal.PlainDate.from(day) };
        const byHour = schedule.scheduledTripsByHour(query);
        for (let hour = 0; hour < 24; hour++) assert.equal(byHour.get(hour) ?? 0, schedule.scheduledTrips({ ...query, hour }), `${day} ${stop} ${hour}`);
      }
    }
    assert.deepEqual([...schedule.scheduledTripsByHour({ route: '95', stop: null, serviceDate: Temporal.PlainDate.from('2027-03-09') })].sort(([a], [b]) => a - b), [
      [1, 1],
      [8, 1],
      [9, 1],
      [23, 1],
    ]);
  });
});

describe('the history file', () => {
  test('packs a trip into records of 10 bytes that read back, and tells day types apart', () => {
    const observations: Observation[] = [
      { sequence: 1, stop: '0042', scheduled: 28_800, delay: -90 },
      { sequence: 300, stop: '9999', scheduled: 90_300, delay: 10_800 },
    ];
    const bytes = packObservations(observations);
    assert.equal(bytes.byteLength, 20);
    assert.deepEqual([...unpackObservations(bytes)], observations);
    assert.deepEqual([20270305, 20270306, 20270307].map(dayTypeOf), ['weekday', 'saturday', 'sunday']);
  });

  test('adds to a trip over time, skips stops it has, and keeps no other trip’s records', () => {
    const history = historyAt(tempFile());
    const trip = (...sequences: number[]) => ({ route: '95', date: 20270309, trip: 'wk-0800', observations: sequences.map((sequence) => ({ sequence, stop: '3009', scheduled: 28_800 + sequence, delay: sequence })) });
    history.record([trip(1, 2)], NOW);
    history.record([trip(2, 3), { ...trip(1), trip: 'other' }], NOW);
    assert.deepEqual(recordedDelays(history), [1, 1, 2, 3]);
    assert.equal(history.recordingSince(), NOW.toString());
    history.record([trip(4)], NOW.add({ hours: 5 }));
    assert.equal(history.recordingSince(), NOW.toString(), 'the first recording time stays');
  });

  test('is a file of its own that is only read when recording is off, and refuses a file of another version', () => {
    const path = tempFile();
    const reader = createReliabilityHistory(path, { write: false });
    assert.deepEqual(reader.delays({ route: '95', stop: null, dayType: null, hour: null }), { delays: [], trips: 0, days: 0 });
    assert.equal(reader.recordingSince(), null);
    assert.equal(existsSync(path), false, 'reading does not create it');
    historyAt(path).record([{ route: '95', date: 20270309, trip: 'a', observations: [{ sequence: 1, stop: '3009', scheduled: 1, delay: 5 }] }], NOW);
    assert.deepEqual(reader.delays({ route: '95', stop: null, dayType: null, hour: null }), { delays: [5], trips: 1, days: 1 });
    const other = tempFile();
    writeFileSync(other, 'not a database');
    assert.throws(() => createReliabilityHistory(other, { write: false }).delays({ route: '95', stop: null, dayType: null, hour: null }));
  });

  test('a format 1 file keeps its trips and is upgraded when recording opens it', () => {
    const path = tempFile();
    const format1 = new DatabaseSync(path);
    format1.exec(`
      CREATE TABLE trip_observations (
        route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, data BLOB NOT NULL,
        PRIMARY KEY (route, date, trip)
      ) WITHOUT ROWID;
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      PRAGMA user_version = 1;
    `);
    format1
      .prepare('INSERT INTO trip_observations (route, date, trip, data) VALUES (?, ?, ?, ?)')
      .run('95', 20270309, 'wk-0800', packObservations([{ sequence: 1, stop: '3009', scheduled: 28_800, delay: 90 }]));
    format1.prepare("INSERT INTO meta (key, value) VALUES ('recording_since', ?)").run(NOW.toString());
    format1.close();

    const reader = createReliabilityHistory(path, { write: false });
    assert.deepEqual(reader.delays({ route: '95', stop: null, dayType: null, hour: null }), { delays: [90], trips: 1, days: 1 });
    assert.equal(reader.recordingSince(), NOW.toString());
    assert.deepEqual(reader.cancellations({ route: '95', dayType: null }), []);
    reader.close();

    const writer = historyAt(path);
    assert.deepEqual(writer.delays({ route: '95', stop: '3009', dayType: null, hour: null }), { delays: [90], trips: 1, days: 1 });
    writer.recordCancellations([{ route: '95', date: 20270309, trip: 'wk-2350', start: 23 * 3600 + 50 * 60 }], NOW);
    assert.equal(writer.cancellations({ route: '95', dayType: null }).length, 1);
    writer.close();

    const upgraded = new DatabaseSync(path, { readOnly: true });
    assert.equal(Number(upgraded.prepare('PRAGMA user_version').get()?.['user_version']), 4);
    upgraded.close();
  });

  test('a format 2 file keeps its trips and cancellations and upgrades in place to format 4', () => {
    const path = tempFile();
    const format2 = new DatabaseSync(path);
    format2.exec(`
      CREATE TABLE trip_observations (
        route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, data BLOB NOT NULL,
        PRIMARY KEY (route, date, trip)
      ) WITHOUT ROWID;
      CREATE TABLE cancelled_trips (
        route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, start INTEGER NOT NULL,
        PRIMARY KEY (route, date, trip)
      ) WITHOUT ROWID;
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      PRAGMA user_version = 2;
    `);
    format2
      .prepare('INSERT INTO trip_observations (route, date, trip, data) VALUES (?, ?, ?, ?)')
      .run('95', 20270309, 'wk-0800', packObservations([{ sequence: 1, stop: '3009', scheduled: 28_800, delay: 90 }]));
    format2
      .prepare('INSERT INTO cancelled_trips (route, date, trip, start) VALUES (?, ?, ?, ?)')
      .run('95', 20270309, 'wk-2350', 23 * 3600 + 50 * 60);
    format2.prepare("INSERT INTO meta (key, value) VALUES ('recording_since', ?)").run(NOW.toString());
    format2.close();

    const reader = createReliabilityHistory(path, { write: false });
    assert.deepEqual(reader.delays({ route: '95', stop: null, dayType: 'weekday', hour: null }), { delays: [90], trips: 1, days: 1 });
    assert.equal(reader.cancellations({ route: '95', dayType: 'weekday' }).length, 1);
    assert.equal(reader.recordingSince('oc-transpo'), NOW.toString());
    assert.equal(reader.recordingSince('sto'), null);
    assert.deepEqual(reader.delays({ agency: 'sto', route: '95', stop: null, dayType: null, hour: null }), { delays: [], trips: 0, days: 0 });
    reader.close();

    const writer = historyAt(path);
    assert.deepEqual(writer.delays({ route: '95', stop: '3009', dayType: 'weekday', hour: 8 }), { delays: [90], trips: 1, days: 1 });
    assert.equal(writer.cancellations({ route: '95', dayType: 'weekday' }).length, 1);
    assert.equal(writer.recordingSince('oc-transpo'), NOW.toString());
    assert.equal(writer.recordingSince('sto'), null);
    writer.close();

    const upgraded = new DatabaseSync(path, { readOnly: true });
    assert.equal(Number(upgraded.prepare('PRAGMA user_version').get()?.['user_version']), 4);
    upgraded.close();
  });

  test('a format 3 file upgrades in place to format 4 and isolates OC Transpo from STO', () => {
    const path = tempFile();
    const format3 = new DatabaseSync(path);
    format3.exec(`
      CREATE TABLE trip_observations (
        route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, day_type TEXT NOT NULL, data BLOB NOT NULL,
        PRIMARY KEY (route, date, trip)
      ) WITHOUT ROWID;
      CREATE TABLE cancelled_trips (
        route TEXT NOT NULL, date INTEGER NOT NULL, trip TEXT NOT NULL, day_type TEXT NOT NULL, start INTEGER NOT NULL,
        PRIMARY KEY (route, date, trip)
      ) WITHOUT ROWID;
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      PRAGMA user_version = 3;
    `);
    format3
      .prepare('INSERT INTO trip_observations (route, date, trip, day_type, data) VALUES (?, ?, ?, ?, ?)')
      .run('15', 20270309, 'oc-1', 'weekday', packObservations([{ sequence: 1, stop: '3009', scheduled: 28_800, delay: 90 }]));
    format3
      .prepare('INSERT INTO cancelled_trips (route, date, trip, day_type, start) VALUES (?, ?, ?, ?, ?)')
      .run('15', 20270309, 'oc-c', 'weekday', 29_000);
    format3.prepare("INSERT INTO meta (key, value) VALUES ('recording_since', ?)").run(NOW.toString());
    format3.close();

    const readerBefore = createReliabilityHistory(path, { write: false });
    assert.equal(readerBefore.recordingSince('oc-transpo'), NOW.toString());
    assert.equal(readerBefore.recordingSince('sto'), null);
    assert.deepEqual(readerBefore.delays({ agency: 'sto', route: '15', stop: null, dayType: null, hour: null }), { delays: [], trips: 0, days: 0 });
    assert.deepEqual(readerBefore.cancellations({ agency: 'sto', route: '15', dayType: null }), []);
    readerBefore.close();

    const writer = historyAt(path);
    const stoLater = NOW.add({ hours: 2 });
    writer.record(
      [
        {
          agency: 'sto',
          route: '15',
          date: 20270309,
          trip: 'sto:wk-0800',
          dayType: 'weekday',
          observations: [
            { sequence: 1, stop: 'RA', scheduled: 30_000, delay: 180 },
            { sequence: 2, stop: 'PORTAGE', scheduled: 30_900, delay: 240 },
          ],
        },
      ],
      stoLater,
    );
    writer.recordCancellations([{ agency: 'sto', route: '15', date: 20270309, trip: 'sto:wk-c', dayType: 'weekday', start: 31_000 }], stoLater);
    assert.deepEqual(writer.delays({ agency: 'oc-transpo', route: '15', stop: '3009', dayType: 'weekday', hour: 8 }), { delays: [90], trips: 1, days: 1 });
    assert.deepEqual(writer.delays({ agency: 'sto', route: '15', stop: null, dayType: 'weekday', hour: 8 }), { delays: [180, 240], trips: 1, days: 1 });
    assert.deepEqual(writer.delays({ agency: 'sto', route: '15', stop: 'RA', dayType: 'weekday', hour: 8 }), { delays: [180], trips: 1, days: 1 });
    assert.equal(writer.delayOf('15', 20270309, 'sto:wk-0800', 'PORTAGE', 'sto'), 240);
    assert.equal(writer.delayOf('15', 20270309, 'sto:wk-0800', 'NOPE', 'sto'), null);
    assert.equal(writer.recordingSince('oc-transpo'), NOW.toString());
    assert.equal(writer.recordingSince('sto'), stoLater.toString());
    assert.equal(writer.cancellations({ agency: 'oc-transpo', route: '15', dayType: null }).length, 1);
    assert.equal(writer.cancellations({ agency: 'sto', route: '15', dayType: null }).length, 1);

    // A separate read-only handle sees newly interned STO stop keys via DB fallback.
    const reader = createReliabilityHistory(path, { write: false });
    assert.deepEqual(reader.delays({ agency: 'sto', route: '15', stop: 'PORTAGE', dayType: 'weekday', hour: 8 }), { delays: [240], trips: 1, days: 1 });
    assert.deepEqual(
      reader.observationsOn(20270309).find((trip) => trip.agency === 'sto')?.observations.map((o) => o.stop),
      ['RA', 'PORTAGE'],
    );
    // Write a new STO stop on writer after reader is already open.
    writer.record(
      [{ agency: 'sto', route: '15', date: 20270309, trip: 'sto:wk-0900', dayType: 'weekday', observations: [{ sequence: 1, stop: 'NEWSTOP', scheduled: 32_400, delay: 30 }] }],
      stoLater,
    );
    assert.deepEqual(reader.delays({ agency: 'sto', route: '15', stop: 'NEWSTOP', dayType: 'weekday', hour: 9 }), { delays: [30], trips: 1, days: 1 });
    assert.equal(reader.observationsOn(20270309).find((trip) => trip.trip === 'sto:wk-0900')?.observations[0]?.stop, 'NEWSTOP');
    reader.close();
    writer.close();

    const upgraded = new DatabaseSync(path, { readOnly: true });
    assert.equal(Number(upgraded.prepare('PRAGMA user_version').get()?.['user_version']), 4);
    upgraded.close();
  });

  test('recording only STO leaves recordingSince for OC Transpo null', () => {
    const history = historyAt(tempFile());
    history.record(
      [{ agency: 'sto', route: '15', date: 20270309, trip: 'sto:t1', dayType: 'weekday', observations: [{ sequence: 1, stop: 'RA', scheduled: 30_000, delay: 60 }] }],
      NOW,
    );
    assert.equal(history.recordingSince(), NOW.toString());
    assert.equal(history.recordingSince('sto'), NOW.toString());
    assert.equal(history.recordingSince('oc-transpo'), null);
    history.close();
  });

  test('refuses a history file of an unknown version', () => {
    const path = tempFile();
    const other = new DatabaseSync(path);
    other.exec('PRAGMA user_version = 5; CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
    other.close();
    assert.throws(() => createReliabilityHistory(path, { write: false }).recordingSince(), /format 5, not 4/);
  });
});

describe('holiday service day types', () => {
  test('counts Friday 2026-12-25 and Friday 2027-01-01 as sunday when the timetable runs holiday service on them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-holiday-gtfs-'));
    writeFileSync(join(dir, 'agency.txt'), 'agency_id,agency_name,agency_url,agency_timezone\nOC,OC Transpo,https://octranspo.com,America/Toronto\n');
    writeFileSync(
      join(dir, 'stops.txt'),
      'stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code,wheelchair_boarding\nS1,3009,RIDEAU,45.426,-75.691,0,,,1\nS2,1234,BANK,45.420,-75.695,0,,,1\n',
    );
    writeFileSync(join(dir, 'routes.txt'), 'route_id,route_short_name,route_long_name,route_type\n95,95,Barrhaven <> Trim,3\n');
    writeFileSync(
      join(dir, 'calendar.txt'),
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20261220,20270110\nSU,0,0,0,0,0,0,1,20261220,20270110\n',
    );
    writeFileSync(
      join(dir, 'calendar_dates.txt'),
      'service_id,date,exception_type\nWK,20261225,2\nSU,20261225,1\nWK,20270101,2\nSU,20270101,1\n',
    );
    writeFileSync(
      join(dir, 'trips.txt'),
      'route_id,service_id,trip_id,trip_headsign,wheelchair_accessible\n95,WK,wk-1000,Trim,1\n95,SU,su-1000,Trim,1\n',
    );
    writeFileSync(
      join(dir, 'stop_times.txt'),
      [
        'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type',
        'wk-1000,10:00:00,10:00:00,S1,1,0,0',
        'wk-1000,10:10:00,10:10:00,S2,2,0,0',
        'su-1000,10:00:00,10:00:00,S1,1,0,0',
        'su-1000,10:10:00,10:10:00,S2,2,0,0',
      ].join('\n'),
    );

    const { importGtfs } = await import('../src/schedule/import.ts');
    const { openSchedule } = await import('../src/schedule/schedule.ts');
    const { directorySource } = await import('../src/schedule/sources.ts');
    const dbPath = join(mkdtempSync(join(tmpdir(), 'ottawamcp-holiday-db-')), 'gtfs.sqlite');
    await importGtfs([{ agency: 'oc-transpo', source: directorySource(dir) }], dbPath);
    const holidaySchedule = openSchedule(dbPath)!;

    try {
      assert.equal(holidaySchedule.dayType(Temporal.PlainDate.from('2026-12-24')), 'weekday');
      assert.equal(holidaySchedule.dayType(Temporal.PlainDate.from('2026-12-25')), 'sunday');
      assert.equal(holidaySchedule.dayType(Temporal.PlainDate.from('2027-01-01')), 'sunday');
      assert.equal(holidaySchedule.dayType(Temporal.PlainDate.from('2027-01-04')), 'weekday');
      // Fixture holiday 2027-03-10 uses HOL only in calendar_dates after cancelling WK.
      assert.equal(schedule.dayType(Temporal.PlainDate.from('2027-03-10')), 'sunday');

      const history = historyAt(tempFile());
      const recorder = createRecorder({ history });
      const observeOn = (isoDate: string, time: string, calls: NonNullable<Update['calls']>) => {
        const instant = Temporal.PlainDateTime.from(`${isoDate}T${time}`).toZonedDateTime('America/Toronto').toInstant();
        const feed = readTripUpdates(liveFeedBytes(time, [{ trip: 'su-1000', calls }], isoDate));
        recorder.observe(feed, holidaySchedule, instant);
      };

      for (const date of ['2026-12-25', '2027-01-01']) {
        observeOn(date, '09:59:30', [{ sequence: 1, depart: '10:02' }, { sequence: 2, arrive: '10:12' }]);
        observeOn(date, '10:05', [{ sequence: 2, arrive: '10:12' }]);
        observeOn(date, '10:10:30', [{ sequence: 2, arrive: '10:12' }]);
        observeOn(date, '10:20', []);
      }

      // Neither Christmas nor New Year's Day appears under weekday; both are stored under sunday.
      assert.equal(history.delays({ route: '95', stop: null, dayType: 'weekday', hour: null }).delays.length, 0);
      assert.equal(history.delays({ route: '95', stop: null, dayType: 'sunday', hour: null }).days, 2);
      assert.equal(dailyReliabilityCsv(history, 20261225)?.split('\n')[1]?.startsWith('oc-transpo,95,10,sunday,'), true);
      assert.equal(dailyReliabilityCsv(history, 20270101)?.split('\n')[1]?.startsWith('oc-transpo,95,10,sunday,'), true);

      // Asking reliability by ISO time on 2026-12-25 uses the holiday day type ('sunday'), not 'weekday'.
      const asked = reliability({ schedule: holidaySchedule, history, now: NOW }, reliabilityInput.parse({ route: '95', time: '2026-12-25T10:15' }));
      assert.equal(asked.day_type, 'sunday');
      assert.equal(asked.days_covered, 2);

      // Even if a later timetable no longer covers 2026-12-25, the stored day type keeps it in sunday.
      assert.equal(reliability({ schedule, history, now: NOW }, reliabilityInput.parse({ route: '95', day_type: 'weekday' })).n, 0);
      assert.equal(reliability({ schedule, history, now: NOW }, reliabilityInput.parse({ route: '95', day_type: 'sunday' })).days_covered, 2);
      const gridResult = reliabilityGrid({ schedule: holidaySchedule, history, now: NOW }, reliabilityGridInput.parse({ route: '95' }));
      assert.equal(gridResult.cells.find((c) => c.day_type === 'sunday' && c.hour === 10)?.days_covered, 2);
      assert.equal(gridResult.cells.find((c) => c.day_type === 'weekday' && c.hour === 10)?.days_covered, 0);
    } finally {
      holidaySchedule.close();
    }
  });
});

describe('summariseDelays', () => {
  test('counts on time as 1 minute early to 5 minutes late, both included, and picks percentiles that were observed', () => {
    const delays = [-61, -60, -1, 0, 299, 300, 301, 600, 900, 1_800];
    assert.deepEqual(summariseDelays(delays), { n: 10, onTime: 0.5, early: 0.1, late: 0.4, median: 299, p90: 900 });
    assert.equal(summariseDelays([]), null);
    assert.deepEqual(summariseDelays([42]), { n: 1, onTime: 1, early: 0, late: 0, median: 42, p90: 42 });
  });
});

/** 25 weekday observations of route 95 at stop 3009 at 8 o'clock, plus others the filters must leave out. */
function seededHistory() {
  const history = historyAt(tempFile());
  const delays = [-120, -120, -60, -60, -60, 0, 0, 0, 0, 0, 120, 120, 120, 120, 120, 300, 300, 300, 301, 301, 600, 600, 600, 900, 900];
  const at = (hour: number, minute = 0) => hour * 3600 + minute * 60;
  const trip = (date: number, id: string, observations: Observation[]) => ({ route: '95', date, trip: id, observations });
  history.record(
    [
      ...delays.map((delay, i) => trip(20270309 + (i % 4), `t${i}`, [{ sequence: 1, stop: '3009', scheduled: at(8, 15), delay }])),
      trip(20270313, 'saturday', [{ sequence: 1, stop: '3009', scheduled: at(8), delay: 3_000 }]),
      trip(20270309, 'nine', [{ sequence: 1, stop: '3009', scheduled: at(9), delay: 3_000 }, { sequence: 2, stop: '1234', scheduled: at(8), delay: 3_000 }]),
      { route: '7', date: 20270309, trip: 'other-route', observations: [{ sequence: 1, stop: '3009', scheduled: at(8), delay: 3_000 }] },
    ],
    NOW.subtract({ hours: 36 }),
  );
  return history;
}

describe('the reliability tool', () => {
  const ask = (history: ReliabilityHistory | undefined, input: Record<string, unknown>) =>
    reliabilityOutput.parse(reliability({ schedule, history, now: NOW }, reliabilityInput.parse(input)));

  test('reports the shares and percentiles of what matches, and says how long it has recorded', () => {
    const result = ask(seededHistory(), { route: 'Route 95', stop_code: '3009', hour: 8, day_type: 'weekday' });
    assert.deepEqual(result, {
      status: 'ok',
      agency: 'oc-transpo',
      route: '95',
      stop_code: '3009',
      stop_name: 'RIDEAU',
      day_type: 'weekday',
      hour: 8,
      n: 25,
      trips: 25,
      days_covered: 4,
      min_observations: MIN_OBSERVATIONS,
      min_trips: MIN_TRIPS,
      min_days: MIN_DAYS,
      recording: { since: '2027-03-08T01:00:00Z', days: 1.5 },
      reason: null,
      on_time_share: 0.64,
      early_share: 0.08,
      late_share: 0.28,
      median_delay_seconds: 120,
      p90_delay_seconds: 600,
      cancelled_share: 0,
      sto_credit: null,
    });
    assert.equal(
      reliabilityText(result),
      [
        'Route 95 at stop 3009 RIDEAU, weekdays, 08:00-08:59: 25 observations from 25 trips over 4 days.',
        'On time 64% (1 min early to 5 min late), more than 5 min late 28%, more than 1 min early 8%.',
        'Median 2 min late, 90th percentile 10 min late.',
        'Recording has run for 1.5 days, since 2027-03-08. Delays are the feed\'s last prediction before each bus passed.',
      ].join('\n'),
    );
  });

  test('time names the hour, and a date-time names the day type too', () => {
    const base = { route: '95', stop_code: '3009' };
    assert.equal(ask(seededHistory(), { ...base, time: '08:40', day_type: 'weekday' }).n, 25);
    // 2027-03-13 is a Saturday.
    const saturday = ask(seededHistory(), { ...base, time: '2027-03-13T08:10' });
    assert.deepEqual([saturday.day_type, saturday.hour, saturday.n], ['saturday', 8, 1]);
    assert.equal(ask(seededHistory(), { ...base, time: '2027-03-13T08:10', day_type: 'weekday' }).day_type, 'weekday');
    assert.throws(() => ask(seededHistory(), { ...base, time: '08:10', hour: 8 }), /not both/);
    assert.throws(() => ask(seededHistory(), { ...base, time: '25:10' }), /not a time of day/);
  });

  test('without a stop, hour or day type it covers the whole route', () => {
    const result = ask(seededHistory(), { route: '95' });
    assert.deepEqual([result.status, result.n, result.stop_code, result.day_type, result.hour], ['ok', 28, null, null, null]);
  });

  test('below the threshold it says so with the count and gives no figure', () => {
    const result = ask(seededHistory(), { route: '95', stop_code: '3009', hour: 8, day_type: 'saturday' });
    assert.equal(result.status, 'insufficient_data');
    assert.equal(result.n, 1);
    assert.deepEqual([result.on_time_share, result.late_share, result.median_delay_seconds, result.p90_delay_seconds], [null, null, null, null]);
    assert.equal(
      reliabilityText(result),
      'Route 95 at stop 3009 RIDEAU, saturdays, 08:00-08:59: not enough data to say (1 of 20 observations, 1 of 10 trips, 1 of 3 days). Not enough history: 1 observation (need 20), 1 trip (need 10), 1 day (need 3). A share or percentile needs every threshold. Recording has run for 1.5 days, since 2027-03-08. No estimate is given.',
    );
  });

  test('writes the reply, the reason and errors in French when asked', () => {
    const french = { route: '95', stop_code: '3009', hour: 8, language: 'fr' };
    assert.equal(
      reliabilityText(ask(seededHistory(), { ...french, day_type: 'weekday' }), 'fr'),
      [
        'Ligne 95 à l’arrêt 3009 RIDEAU, en semaine, 08:00-08:59 : 25 observations de 25 voyages sur 4 jours.',
        'À l’heure : 64 % (de 1 min d’avance à 5 min de retard), plus de 5 min de retard : 28 %, plus de 1 min d’avance : 8 %.',
        'Médiane : 2 min de retard, 90e centile : 10 min de retard.',
        'L’enregistrement a commencé le 2027-03-08, il y a 1,5 jour. Les retards sont la dernière prévision du flux avant le passage de chaque bus.',
      ].join('\n'),
    );
    assert.equal(
      reliabilityText(ask(seededHistory(), { ...french, day_type: 'saturday' }), 'fr'),
      'Ligne 95 à l’arrêt 3009 RIDEAU, le samedi, 08:00-08:59 : pas assez de données pour se prononcer (observations : 1 sur 20, voyages : 1 sur 10, jours : 1 sur 3). Historique insuffisant : 1 observation (il en faut 20), 1 voyage (il en faut 10), 1 jour (il en faut 3). Une proportion ou un centile exige que chaque seuil soit atteint. L’enregistrement a commencé le 2027-03-08, il y a 1,5 jour. Aucune estimation n’est donnée.',
    );
    assert.match(ask(undefined, french).reason ?? '', /^Aucun retard n’a encore été enregistré/);
    assert.throws(() => ask(seededHistory(), { route: 'Line 1', language: 'fr' }), (error) => error instanceof ToolError && /est l’O-Train/.test(error.french ?? ''));
  });

  test('2 of 10 scheduled trips cancelled returns a cancelled share of 0.2', () => {
    const history = historyAt(tempFile());
    history.recordCancellations(
      [
        { route: '95', date: 20270309, trip: 'wk-0800', start: 28_800 },
        { route: '95', date: 20270309, trip: 'wk-2350', start: 23 * 3600 + 50 * 60 },
      ],
      NOW,
    );
    const tenTrips = { ...schedule, scheduledTrips: () => 10 };
    const result = reliabilityOutput.parse(reliability({ schedule: tenTrips, history, now: NOW }, reliabilityInput.parse({ route: '95' })));
    assert.equal(result.cancelled_share, 0.2);
    assert.match(reliabilityText(result), /Cancelled 20% of scheduled trips/);
  });

  test('a cancelled trip counts at its own hour once a new timetable gives its id to another route', () => {
    const history = historyAt(tempFile());
    history.recordCancellations([{ route: '95', date: 20270309, trip: 'wk-0805', start: 14 * 3600 }], NOW);
    const tenTrips = { ...schedule, scheduledTrips: () => 10 };
    const share = (hour: number) => reliability({ schedule: tenTrips, history, now: NOW }, reliabilityInput.parse({ route: '95', hour })).cancelled_share;
    assert.deepEqual([share(8), share(14)], [0, 0.1]);
  });

  test('the text leaves cancellations out when none were recorded', () => {
    const result = ask(seededHistory(), { route: '95', stop_code: '3009', hour: 8, day_type: 'weekday' });
    assert.equal(result.cancelled_share, 0);
    assert.doesNotMatch(reliabilityText(result), /Cancel/);
  });

  test('one trip with many stops is not enough for a whole-route figure', () => {
    const history = historyAt(tempFile());
    history.record(
      [
        {
          route: '95',
          date: 20270309,
          trip: 'one-trip',
          observations: Array.from({ length: 40 }, (_, i) => ({
            sequence: i + 1,
            stop: String(3000 + i).padStart(4, '0'),
            scheduled: 28_800 + i,
            delay: 60,
          })),
        },
      ],
      NOW,
    );
    const result = ask(history, { route: '95' });
    assert.equal(result.status, 'insufficient_data');
    assert.equal(result.n, 40);
    assert.deepEqual([result.on_time_share, result.late_share, result.median_delay_seconds, result.p90_delay_seconds], [null, null, null, null]);
    assert.match(result.reason ?? '', /trip/);
    assert.match(result.reason ?? '', /day/);
  });

  test('12 trips over 4 days at one stop and hour return a figure', () => {
    const history = historyAt(tempFile());
    const dates = [20270309, 20270310, 20270311, 20270312];
    history.record(
      Array.from({ length: 12 }, (_, i) => ({
        route: '95',
        date: dates[i % 4]!,
        trip: `t${i}`,
        observations: [
          { sequence: 1, stop: '3009', scheduled: 8 * 3600 + 15 * 60, delay: 60 },
          ...(i < 8 ? [{ sequence: 2, stop: '3009', scheduled: 8 * 3600 + 20 * 60, delay: 90 }] : []),
        ],
      })),
      NOW,
    );
    const result = ask(history, { route: '95', stop_code: '3009', hour: 8, day_type: 'weekday' });
    assert.equal(result.status, 'ok');
    assert.equal(result.n, 20);
    assert.equal(result.trips, 12);
    assert.equal(result.days_covered, 4);
  });

  test('with no local history it reads the hosted figures, and a network failure does not throw', async (t) => {
    t.mock.method(console, 'error', () => undefined);
    const hosted = ask(seededHistory(), { route: '95', stop_code: '3009', hour: 8, day_type: 'weekday' });
    const remote = await reliabilityAnswer(
      { schedule, history: undefined, now: NOW, remote: 'https://example.test', fetchRemote: async () => hosted },
      reliabilityInput.parse({ route: '95', stop_code: '3009', hour: 8, day_type: 'weekday' }),
    );
    assert.equal(remote.status, 'ok');
    assert.equal(remote.n, 25);
    assert.equal(remote.reason, null);
    const failed = await reliabilityAnswer(
      {
        schedule,
        history: undefined,
        now: NOW,
        remote: 'https://example.test',
        fetchRemote: async () => {
          throw new Error('network down');
        },
      },
      reliabilityInput.parse({ route: '95' }),
    );
    assert.equal(failed.status, 'insufficient_data');
    assert.equal(failed.reason, 'The hosted reliability history could not be reached.');
  });

  test('tool description states what local installs send to the hosted history, how to disable it, and what is kept', () => {
    assert.match(reliabilityDescription, /https:\/\/ottawatransportmcp\.xyz/);
    assert.match(reliabilityDescription, /route.*stop_code.*hour.*time.*day_type/);
    assert.match(reliabilityDescription, /OTTAWA_RELIABILITY_URL=off/);
    assert.match(reliabilityDescription, /counts only calls and errors per tool name, not what was asked or who made them/);
  });

  test('with nothing recorded, or no history at all, it says that and not a guess', () => {
    for (const history of [undefined, createReliabilityHistory(tempFile(), { write: false }), historyAt(tempFile())]) {
      const result = ask(history, { route: '95' });
      assert.deepEqual([result.status, result.n, result.recording], ['insufficient_data', 0, { since: null, days: 0 }]);
      assert.match(reliabilityText(result), /recording is off or has only just started\. No estimate is given\.$/);
    }
  });

  test('says for a short recording that it began less than a day ago', () => {
    const history = historyAt(tempFile());
    history.record([{ route: '95', date: 20270309, trip: 'a', observations: [{ sequence: 1, stop: '3009', scheduled: 28_800, delay: 0 }] }], NOW.subtract({ hours: 3 }));
    assert.match(reliabilityText(ask(history, { route: '95' })), /Recording began 2027-03-09, less than a day ago\./);
  });

  test('answers whole-route STO reliability with attribution, disambiguates shared route numbers, and rejects stop_code on STO', async () => {
    const { importGtfs } = await import('../src/schedule/import.ts');
    const { openSchedule } = await import('../src/schedule/schedule.ts');
    const { directorySource } = await import('../src/schedule/sources.ts');
    const { FIXTURES } = await import('./helpers.ts');
    const dbPath = join(mkdtempSync(join(tmpdir(), 'ottawamcp-rel-sto-')), 'gtfs.sqlite');
    await importGtfs(
      [
        { agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) },
        { agency: 'sto', source: directorySource(join(FIXTURES, 'sto-gtfs')) },
      ],
      dbPath,
    );
    const combined = openSchedule(dbPath)!;
    const history = historyAt(tempFile());
    const dates = [20270309, 20270310, 20270311];
    try {
      history.record(
        Array.from({ length: 12 }, (_, i) => ({
          agency: 'sto' as const,
          route: '15',
          date: dates[i % 3]!,
          trip: `sto:t${i}`,
          dayType: 'weekday' as const,
          observations: [
            { sequence: 1, stop: 'RA', scheduled: 8 * 3600 + 20 * 60, delay: i < 6 ? 60 : 400 },
            { sequence: 2, stop: 'PORTAGE', scheduled: 8 * 3600 + 35 * 60, delay: i < 6 ? 60 : 400 },
          ],
        })),
        NOW.subtract({ hours: 24 }),
      );
      history.recordCancellations([{ agency: 'sto', route: '15', date: 20270309, trip: 'sto:wk-0800', dayType: 'weekday', start: 8 * 3600 + 20 * 60 }], NOW.subtract({ hours: 24 }));

      // Route 15 exists only on STO in the fixture, so omitting agency resolves to STO.
      const autoSto = reliabilityOutput.parse(reliability({ schedule: combined, history, now: NOW }, reliabilityInput.parse({ route: '15', hour: 8, day_type: 'weekday' })));
      assert.equal(autoSto.agency, 'sto');
      assert.equal(autoSto.status, 'ok');
      assert.equal(autoSto.n, 24);
      assert.equal(autoSto.trips, 12);
      assert.equal(autoSto.on_time_share, 0.5);
      assert.equal(autoSto.late_share, 0.5);
      // STO fixture schedules wk-0800 on 2027-03-09 and 2027-03-10 (not 2027-03-11): 1 cancelled of 2 scheduled = 0.5.
      assert.equal(autoSto.cancelled_share, 0.5);
      assert.match(autoSto.sto_credit ?? '', /Société de transport de l'Outaouais \(STO\)/);
      assert.match(reliabilityText(autoSto), /^STO Route 15, weekdays, 08:00-08:59:/);
      assert.match(reliabilityText(autoSto), /Société de transport de l'Outaouais \(STO\)/);

      // stop_code on STO is rejected with INVALID_INPUT.
      assert.throws(
        () => reliability({ schedule: combined, history, now: NOW }, reliabilityInput.parse({ agency: 'sto', route: '15', stop_code: '3009' })),
        { code: 'INVALID_INPUT' },
      );

      // When both OC Transpo and STO share a route number, default is OC Transpo; agency='sto' selects STO.
      const shared: Schedule = {
        ...combined,
        routes: [...combined.routes, { route: '15', agency: 'oc-transpo', mode: 'bus', name: 'Blair', headsigns: [] }],
      };
      assert.equal(reliability({ schedule: shared, history, now: NOW }, reliabilityInput.parse({ route: '15' })).agency, 'oc-transpo');
      assert.equal(reliability({ schedule: shared, history, now: NOW }, reliabilityInput.parse({ agency: 'sto', route: '15' })).agency, 'sto');
      assert.throws(
        () => reliability({ schedule: combined, history, now: NOW }, reliabilityInput.parse({ agency: 'oc-transpo', route: '15' })),
        /not an OC Transpo route/,
      );
      assert.throws(
        () => reliability({ schedule: combined, history, now: NOW }, reliabilityInput.parse({ agency: 'sto', route: '95' })),
        /not an STO route/,
      );

      // reliabilityRoutes lists both agencies with sto_updated; reliabilityGrid works for STO.
      const list = reliabilityRoutesOutput.parse(reliabilityRoutes({ schedule: combined, history, now: NOW }));
      assert.deepEqual(list.routes.map(({ agency, route }) => `${agency}:${route}`), ['oc-transpo:95', 'sto:15']);
      assert.equal(list.sto_updated, combined.feedEnd.toString());
      const stoGrid = reliabilityGridOutput.parse(reliabilityGrid({ schedule: combined, history, now: NOW }, reliabilityGridInput.parse({ agency: 'sto', route: '15' })));
      assert.equal(stoGrid.agency, 'sto');
      assert.equal(stoGrid.route_name, 'DES ÉRABLES');
      assert.equal(stoGrid.overall.status, 'ok');
      assert.equal(stoGrid.cells.find((c) => c.day_type === 'weekday' && c.hour === 8)?.n, 24);
      assert.match(stoGrid.sto_credit ?? '', /Société de transport de l'Outaouais \(STO\)/);
    } finally {
      history.close();
      combined.close();
    }
  });

  test('rejects what it has no history for: an unknown route or stop, an O-Train route, a stop the route does not serve', () => {
    for (const [input, message] of [
      [{ route: '999' }, /No route 999/],
      [{ route: '95', stop_code: '9999' }, /No OC Transpo stop has code 9999/],
      [{ route: 'Line 1' }, /O-Train/],
    ] as const) {
      assert.throws(() => ask(seededHistory(), input), message);
    }
  });

  test('answers from its own file even when the history cannot be read', (t) => {
    t.mock.method(console, 'error', () => undefined);
    const unreadable: ReliabilityHistory = {
      ...historyAt(tempFile()),
      delays: () => assert.fail('database disk image is malformed'),
    };
    const result = ask(unreadable, { route: '95' });
    assert.deepEqual([result.status, result.n, result.reason], ['insufficient_data', 0, 'The recorded history could not be read.']);
  });

  test('is registered as read-only and local, and a recorder that fails does not change its answer', async () => {
    const failing: ReliabilityHistory = { ...seededHistory(), record: () => assert.fail('disk full') };
    const messages: string[] = [];
    const check = createReliabilityRecorder({
      trips: async () => Promise.reject(new Error('feed fell over')),
      withSchedule: async (use) => use(schedule),
      history: failing,
      retentionDays: 90,
      log: (message) => messages.push(message),
    });
    await check.check();
    assert.equal(messages.length, 1);

    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0' });
    await createServerFactory({ dbPath: await buildFixtureDb(), traffic: createTrafficFeeds(async () => ({})), reliability: failing })().connect(serverEnd);
    await client.connect(clientEnd);
    const { tools } = await client.listTools();
    assert.deepEqual(tools.find((tool) => tool.name === 'reliability')?.annotations, { readOnlyHint: true, openWorldHint: false });
    const reply = await client.callTool({ name: 'reliability', arguments: { route: '95', stop_code: '3009', hour: 8, day_type: 'weekday' } });
    assert.notEqual(reply.isError, true);
    assert.equal(reliabilityOutput.parse(reply.structuredContent).n, 25);
    assert.match(String((reply.content as { text: string }[])[0]?.text), /^Route 95 at stop 3009 RIDEAU, weekdays/);
    await client.close();
  });
});

describe('the reliability routes list', () => {
  test('lists each OC Transpo and STO bus route once, joining its names, and leaves out the O-Train', () => {
    const withMore: Schedule = {
      ...schedule,
      routes: [
        ...schedule.routes,
        { route: '95', agency: 'oc-transpo', mode: 'bus', name: 'Express', headsigns: [] },
        { route: '95', agency: 'oc-transpo', mode: 'bus', name: '', headsigns: [] },
        { route: '20', agency: 'sto', mode: 'bus', name: 'Gatineau', headsigns: [] },
      ],
    };
    const result = reliabilityRoutesOutput.parse(reliabilityRoutes({ schedule: withMore, history: seededHistory(), now: NOW }));
    assert.deepEqual(result, {
      recording: { since: '2027-03-08T01:00:00Z', days: 1.5 },
      sto_updated: schedule.feedEnd.toString(),
      problem: null,
      routes: [
        { agency: 'oc-transpo', route: '95', name: 'Barrhaven Centre <> Trim / Express' },
        { agency: 'sto', route: '20', name: 'Gatineau' },
      ],
    });
  });

  test('needs the timetable, and says so when the history cannot be read', (t) => {
    assert.throws(() => reliabilityRoutes({ schedule: null, history: seededHistory(), now: NOW }), { code: 'NO_DATABASE' });
    t.mock.method(console, 'error', () => undefined);
    const unreadable: ReliabilityHistory = { ...seededHistory(), recordingSince: () => assert.fail('database disk image is malformed') };
    const result = reliabilityRoutes({ schedule, history: unreadable, now: NOW });
    assert.deepEqual(result, {
      recording: { since: null, days: 0 },
      sto_updated: null,
      problem: 'The recorded history could not be read.',
      routes: [{ agency: 'oc-transpo', route: '95', name: 'Barrhaven Centre <> Trim' }],
    });
  });
});

describe('the reliability grid', () => {
  const FIGURES = ['status', 'n', 'trips', 'days_covered', 'cancelled_share', 'on_time_share', 'early_share', 'late_share', 'median_delay_seconds', 'p90_delay_seconds'] as const;
  const figuresOf = (result: object) => Object.fromEntries(FIGURES.map((key) => [key, (result as Record<string, unknown>)[key] ?? null]));
  const grid = (history: ReliabilityHistory | undefined, input: Record<string, unknown>) =>
    reliabilityGridOutput.parse(reliabilityGrid({ schedule, history, now: NOW }, reliabilityGridInput.parse(input)));

  /** seededHistory, plus cancelled trips at 08:00 and 08:10, 23:50, 25:10, and one the timetable no longer has, on several day types. */
  function historyWithCancellations() {
    const history = seededHistory();
    history.recordCancellations(
      [
        { route: '95', date: 20270309, trip: 'wk-0800', start: 28_800 },
        { route: '95', date: 20270311, trip: 'wk-0800', start: 28_800 },
        { route: '95', date: 20270310, trip: 'wk-2350', start: 23 * 3600 + 50 * 60 },
        { route: '95', date: 20270311, trip: 'wk-2510', start: 25 * 3600 + 10 * 60 },
        { route: '95', date: 20270313, trip: 'gone', start: 9 * 3600 },
      ],
      NOW,
    );
    return history;
  }

  test('every day type and hour, and all of them, give what the reliability tool gives for that question', () => {
    for (const stop_code of [undefined, '3009']) {
      const history = historyWithCancellations();
      const result = grid(history, { route: 'Route 95', stop_code });
      assert.deepEqual(
        result.cells.map(({ day_type, hour }) => `${day_type}:${hour}`),
        DAY_TYPES.flatMap((day) => Array.from({ length: 24 }, (_, hour) => `${day}:${hour}`)),
      );
      const ask = (day_type?: DayType, hour?: number) =>
        figuresOf(reliability({ schedule, history, now: NOW }, reliabilityInput.parse({ route: '95', stop_code, day_type, hour })));
      assert.deepEqual(figuresOf(result.overall), ask(), `overall at ${stop_code}`);
      for (const cell of result.cells) assert.deepEqual(figuresOf(cell), ask(cell.day_type, cell.hour), `${cell.day_type} ${cell.hour} at ${stop_code}`);
      assert.equal(result.problem, null);
      assert.deepEqual(result.recording, { since: '2027-03-08T01:00:00Z', days: 1.5 });
    }
    const whole = grid(historyWithCancellations(), { route: '95' });
    const cell = (day: DayType, hour: number) => whole.cells.find((c) => c.day_type === day && c.hour === hour)!;
    assert.deepEqual([whole.route, whole.route_name, whole.stop_code, whole.stop_name], ['95', 'Barrhaven Centre <> Trim', null, null]);
    assert.equal(whole.overall.status, 'ok');
    assert.equal(cell('weekday', 8).status, 'ok');
    assert.equal(cell('weekday', 8).n, 26);
    // wk-0800 runs on 3 of the 4 weekdays: 2027-03-10 is a holiday.
    assert.equal(cell('weekday', 8).cancelled_share, 0.667);
    assert.equal(cell('saturday', 9).cancelled_share, null, 'no 9 o’clock trip is scheduled on Saturdays');
  });

  test('drills down to one stop', () => {
    const result = grid(seededHistory(), { route: '95', stop_code: '3009' });
    assert.deepEqual([result.stop_code, result.stop_name], ['3009', 'RIDEAU']);
    const weekday8 = result.cells.find((c) => c.day_type === 'weekday' && c.hour === 8)!;
    assert.deepEqual(figuresOf(weekday8), {
      status: 'ok',
      n: 25,
      trips: 25,
      days_covered: 4,
      cancelled_share: 0,
      on_time_share: 0.64,
      early_share: 0.08,
      late_share: 0.28,
      median_delay_seconds: 120,
      p90_delay_seconds: 600,
    });
    assert.equal(result.overall.n, 27, 'the 25 at 8, the Saturday one and the 9 o’clock one, not the stop 1234 one');
  });

  test('rejects an unknown route or stop, an O-Train route, stop_code on STO, and a stop the route does not serve, as the reliability tool does', () => {
    const withSto: Schedule = { ...schedule, routes: [...schedule.routes, { route: '20', agency: 'sto', mode: 'bus', name: 'Gatineau', headsigns: [] }] };
    for (const [input, message] of [
      [{ route: '999' }, /No route 999/],
      [{ route: '95', stop_code: '9999' }, /No OC Transpo stop has code 9999/],
      [{ route: 'Line 1' }, /O-Train/],
      [{ agency: 'sto', route: '20', stop_code: '3009' }, /OC Transpo 4-digit stop codes/],
      [{ agency: 'oc-transpo', route: '20' }, /not an OC Transpo route/],
    ] as const) {
      assert.throws(() => reliabilityGrid({ schedule: withSto, history: seededHistory(), now: NOW }, reliabilityGridInput.parse(input)), message);
    }
    assert.throws(() => reliabilityGrid({ schedule: null, history: seededHistory(), now: NOW }, reliabilityGridInput.parse({ route: '95' })), { code: 'NO_DATABASE' });
  });

  test('with nothing recorded, or no history at all, every cell has insufficient data', () => {
    for (const history of [undefined, createReliabilityHistory(tempFile(), { write: false }), historyAt(tempFile())]) {
      const result = grid(history, { route: '95' });
      assert.equal(result.problem, null);
      assert.deepEqual(result.recording, { since: null, days: 0 });
      assert.deepEqual(result.overall, { status: 'insufficient_data', n: 0, trips: 0, days_covered: 0, cancelled_share: null });
      assert.equal(result.cells.length, 72);
      assert.ok(result.cells.every((cell) => cell.status === 'insufficient_data' && cell.n === 0 && cell.cancelled_share === null));
    }
  });

  test('says so when the history cannot be read, and gives no figure', (t) => {
    t.mock.method(console, 'error', () => undefined);
    for (const broken of ['sampleByHour', 'cancellations', 'recordingSince'] as const) {
      const unreadable: ReliabilityHistory = { ...historyWithCancellations(), [broken]: () => assert.fail('database disk image is malformed') };
      const result = grid(unreadable, { route: '95' });
      assert.equal(result.problem, 'The recorded history could not be read.', broken);
      assert.deepEqual(result.recording, { since: null, days: 0 });
      assert.deepEqual(result.overall, { status: 'insufficient_data', n: 0, trips: 0, days_covered: 0, cancelled_share: null });
      assert.equal(result.cells.length, 72);
      assert.ok(result.cells.every((cell) => cell.status === 'insufficient_data' && cell.n === 0));
    }
  });
});

describe('starting the recorder', () => {
  const quiet = { trips: async () => ({ status: 'unavailable', reason: 'no key' }) as const, log: () => undefined };

  test('reads its settings from the environment, and the hosted server records unless told not to', () => {
    assert.deepEqual(reliabilityConfig('/data/gtfs.sqlite', true, {}), { path: join('/data', 'reliability.sqlite'), retentionDays: 90, enabled: true });
    assert.equal(reliabilityConfig('/data/gtfs.sqlite', false, {}).enabled, false);
    assert.equal(reliabilityConfig('/data/gtfs.sqlite', true, { OTTAWA_RELIABILITY: '0' }).enabled, false);
    assert.equal(reliabilityConfig('/data/gtfs.sqlite', false, { OTTAWA_RELIABILITY: '1' }).enabled, true);
    assert.deepEqual(reliabilityConfig('/data/gtfs.sqlite', true, { OTTAWA_RELIABILITY_DB: '/x/h.sqlite', OTTAWA_RELIABILITY_DAYS: '14' }), { path: '/x/h.sqlite', retentionDays: 14, enabled: true });
    assert.equal(reliabilityConfig('/data/gtfs.sqlite', true, { OTTAWA_RELIABILITY_DAYS: 'soon' }).retentionDays, 90);
    assert.equal(reliabilityConfig('/data/gtfs.sqlite', true, { OTTAWA_RELIABILITY_DAYS: '0' }).retentionDays, 90);
    assert.equal(reliabilityExportDir({ path: join('/data', 'reliability.sqlite') }, {}), join('/data', 'exports'));
    assert.equal(reliabilityExportDir({ path: join('/data', 'reliability.sqlite') }, { OTTAWA_RELIABILITY_EXPORT_DIR: '/backups' }), '/backups');
    assert.equal(reliabilityRemoteUrl({}), 'https://ottawatransportmcp.xyz');
    assert.equal(reliabilityRemoteUrl({ OTTAWA_RELIABILITY_URL: '0' }), null);
    assert.equal(reliabilityRemoteUrl({ OTTAWA_RELIABILITY_URL: 'https://example.test/' }), 'https://example.test');
  });

  test('creates nothing and starts no timer when it is off', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-off-'));
    const started = startReliability({ ...quiet, dbPath: join(dir, 'gtfs.sqlite'), enabledByDefault: true }, { OTTAWA_RELIABILITY: '0' });
    assert.equal(existsSync(join(dir, 'reliability.sqlite')), false);
    started.stop();
  });

  test('is off, and says so, when the data folder cannot be written', () => {
    const blocker = tempFile('a-file');
    writeFileSync(blocker, '');
    const messages: string[] = [];
    const started = startReliability({ ...quiet, log: (message) => messages.push(message), dbPath: join(blocker, 'gtfs.sqlite'), enabledByDefault: true }, {});
    assert.equal(messages.length, 1);
    assert.match(messages[0]!, /recording is off/);
    started.stop();
  });

  test('is on in a folder it can write, writes nothing until a bus has passed, and stops its timer when stopped', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-on-'));
    const started = startReliability({ ...quiet, dbPath: join(dir, 'gtfs.sqlite'), enabledByDefault: true }, {});
    assert.deepEqual(started.history.delays({ route: '95', stop: null, dayType: null, hour: null }), { delays: [], trips: 0, days: 0 });
    assert.equal(existsSync(join(dir, 'reliability.sqlite')), false);
    started.stop();
  });
});

describe('the daily summary export', () => {
  const at = (hour: number, minute = 0) => hour * 3600 + minute * 60;
  const observation = (sequence: number, scheduled: number, delay: number): Observation => ({ sequence, stop: '3009', scheduled, delay });

  /** On 2027-03-09: routes 95, 10 and 7, one trip of route 10 spanning 8 and 9 o'clock. On 2027-03-08: one route 95 trip. */
  function dayHistory() {
    const history = historyAt(tempFile());
    const delays = [-61, -60, -1, 0, 299, 300, 301, 600, 900, 1_800];
    history.record(
      [
        ...delays.map((delay, i) => ({ route: '95', date: 20270309, trip: `t${i}`, observations: [observation(1, at(8, i), delay)] })),
        { route: '10', date: 20270309, trip: 'span', observations: [observation(1, at(8, 50), 0), observation(2, at(8, 55), 0), observation(3, at(9, 5), 400)] },
        { route: '10', date: 20270309, trip: 'nine', observations: [observation(1, at(9, 10), 0)] },
        { route: '7', date: 20270309, trip: 'late-night', observations: [observation(1, at(25, 10), 120)] },
        { route: '95', date: 20270308, trip: 'before', observations: [observation(1, at(8), 30)] },
      ],
      NOW,
    );
    return history;
  }

  test('buckets one service date by route and hour, counting a trip once in each hour it touched, in route number order', () => {
    const history = dayHistory();
    const buckets = history.dailyBuckets(20270309).map(({ route, hour, delays, trips }) => ({ route, hour, delays: [...delays].sort((a, b) => a - b), trips }));
    assert.deepEqual(
      buckets.map(({ route, hour, trips }) => [route, hour, trips]),
      [
        ['7', 1, 1],
        ['10', 8, 1],
        ['10', 9, 2],
        ['95', 8, 10],
      ],
    );
    assert.deepEqual(buckets.find((bucket) => bucket.route === '10' && bucket.hour === 9)?.delays, [0, 400]);
    assert.deepEqual(history.dailyBuckets(20270310), []);
    assert.deepEqual(history.recordedDates(), [20270308, 20270309]);
    const missing = createReliabilityHistory(tempFile(), { write: false });
    assert.deepEqual(missing.dailyBuckets(20270309), []);
    assert.deepEqual(missing.recordedDates(), []);
  });

  test('writes a CSV row per route and hour with shares to 3 decimals and observed percentiles', () => {
    const csv = dailyReliabilityCsv(dayHistory(), 20270309);
    assert.equal(
      csv,
      [
        DAILY_CSV_HEADER,
        'oc-transpo,7,1,weekday,1,1,1,0,120,120',
        'oc-transpo,10,8,weekday,2,1,1,0,0,0',
        'oc-transpo,10,9,weekday,2,2,0.5,0.5,0,400',
        'oc-transpo,95,8,weekday,10,10,0.5,0.4,299,900',
        '',
      ].join('\n'),
    );
    assert.equal(DAILY_CSV_HEADER, 'agency,route,hour,day_type,observations,trips,on_time_share,late_share,median_delay_seconds,p90_delay_seconds');
    assert.equal(dailyReliabilityCsv(dayHistory(), 20270310), null);

    const thirds = historyAt(tempFile());
    thirds.record([0, 0, 400].map((delay, i) => ({ route: '95', date: 20270313, trip: `s${i}`, observations: [observation(1, at(8), delay)] })), NOW);
    assert.equal(dailyReliabilityCsv(thirds, 20270313)?.split('\n')[1], 'oc-transpo,95,8,saturday,3,3,0.667,0.333,0,400');

    const mixed = dayHistory();
    mixed.record([{ agency: 'sto', route: '15', date: 20270309, trip: 'sto:s1', observations: [{ sequence: 1, stop: 'RA', scheduled: at(8), delay: 60 }] }], NOW);
    assert.equal(dailyReliabilityCsv(mixed, 20270309)?.split('\n').at(-2), 'sto,15,8,weekday,1,1,1,0,60,60');
  });

  test('writes a date once, whole, and leaves a date with nothing recorded alone', () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'ottawamcp-export-')), 'exports');
    const history = dayHistory();
    const first = writeDailyReliabilityExport(history, dir, 20270309);
    assert.deepEqual(first, { written: true, path: join(dir, 'reliability-2027-03-09.csv'), rows: 4 });
    assert.equal(readFileSync(first.path, 'utf8'), dailyReliabilityCsv(history, 20270309));
    assert.deepEqual(readdirSync(dir), ['reliability-2027-03-09.csv'], 'no temporary file is left');

    const unread: ReliabilityHistory = { ...history, dailyBuckets: () => assert.fail('an existing export is not read again') };
    assert.deepEqual(writeDailyReliabilityExport(unread, dir, 20270309), { written: false, path: first.path, rows: 0 });

    assert.deepEqual(writeDailyReliabilityExport(history, dir, 20270310), { written: false, path: join(dir, 'reliability-2027-03-10.csv'), rows: 0 });
    assert.equal(existsSync(join(dir, 'reliability-2027-03-10.csv')), false);
  });

  test('prunes exports of dates before the cutoff and nothing else', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-prune-'));
    for (const name of ['reliability-2027-01-31.csv', 'reliability-2027-02-01.csv', 'reliability-2027-02-02.csv', 'notes.txt', 'reliability-old.csv']) writeFileSync(join(dir, name), '');
    assert.equal(pruneDailyExports(dir, 20270201), 1);
    assert.deepEqual(readdirSync(dir).sort(), ['notes.txt', 'reliability-2027-02-01.csv', 'reliability-2027-02-02.csv', 'reliability-old.csv']);
    assert.equal(pruneDailyExports(join(dir, 'missing'), 20270201), 0);
  });

  test('reads only real calendar dates written YYYY-MM-DD', () => {
    assert.equal(parseIsoDate('2027-03-09'), 20270309);
    assert.equal(parseIsoDate('2024-02-29'), 20240229);
    for (const bad of ['2026-02-30', '2027-13-01', '2027-3-9', '20270309', 'yesterday', '', '2027-03-09T00:00']) assert.equal(parseIsoDate(bad), null, bad);
    assert.equal(formatGtfsDate(20270309), '2027-03-09');
    assert.equal(exportFileName(20270309), 'reliability-2027-03-09.csv');
  });

  test('the recorder exports yesterday once its last trips are over, and prunes exports with the history', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-recorder-export-'));
    writeFileSync(join(dir, 'reliability-2027-01-01.csv'), 'old');
    const history = dayHistory();
    // 03:00 in Ottawa on 2027-03-09: yesterday's trips may still be running.
    let clock = Date.parse('2027-03-09T08:00:00Z');
    const check = createReliabilityRecorder({
      trips: async () => ({ status: 'checked', feed: feedAt('08:00', []) }),
      withSchedule: async (use) => use(schedule),
      history,
      retentionDays: 30,
      exportDir: dir,
      clock: () => clock,
      log: (message, error) => assert.fail(`${message} ${String(error)}`),
    });
    await check.check();
    assert.deepEqual(readdirSync(dir), [], 'the old export is pruned and yesterday waits');
    clock = Date.parse('2027-03-09T09:00:00Z');
    await check.check();
    assert.deepEqual(readdirSync(dir), ['reliability-2027-03-08.csv']);
    assert.equal(readFileSync(join(dir, 'reliability-2027-03-08.csv'), 'utf8'), `${DAILY_CSV_HEADER}\noc-transpo,95,8,weekday,1,1,1,0,30,30\n`);
  });

  test('prunes and exports yesterday even when the live feed is unavailable', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-recorder-offline-'));
    writeFileSync(join(dir, 'reliability-2027-01-01.csv'), 'old');
    const history = dayHistory();
    const check = createReliabilityRecorder({
      trips: async () => ({ status: 'unavailable', reason: 'outage' }),
      withSchedule: async (use) => use(schedule),
      history,
      retentionDays: 30,
      exportDir: dir,
      clock: () => Date.parse('2027-03-09T09:00:00Z'),
      log: (message, error) => assert.fail(`${message} ${String(error)}`),
    });
    await check.check();
    assert.deepEqual(readdirSync(dir), ['reliability-2027-03-08.csv']);
  });
});

describe('reliability edge-case regressions', () => {
  test('cancelled_share ignores cancellations from dates with no scheduled trips in the loaded timetable', () => {
    const history = seededHistory();
    history.recordCancellations(
      [
        // Outside the fixture timetable's scheduled days for wk-0800 (2027-01-01 has 0 scheduled trips).
        { route: '95', date: 20270101, trip: 'old-1', start: 8 * 3600 },
        { route: '95', date: 20270101, trip: 'old-2', start: 8 * 3600 + 10 },
        { route: '95', date: 20270101, trip: 'old-3', start: 8 * 3600 + 20 },
        { route: '95', date: 20270101, trip: 'old-4', start: 8 * 3600 + 30 },
        { route: '95', date: 20270309, trip: 'wk-0800', start: 8 * 3600 },
      ],
      NOW,
    );
    const point = reliability({ schedule, history, now: NOW }, reliabilityInput.parse({ route: '95', hour: 8, day_type: 'weekday' }));
    const gridResult = reliabilityGrid({ schedule, history, now: NOW }, reliabilityGridInput.parse({ route: '95' }));
    const cell = gridResult.cells.find((c) => c.day_type === 'weekday' && c.hour === 8)!;
    assert.equal(point.cancelled_share, 0.333);
    assert.equal(cell.cancelled_share, 0.333);
  });

  test('recorder removes a stop from pending when a later poll marks it skipped', () => {
    const history = historyAt(tempFile());
    const recorder = createRecorder({ history });
    recorder.observe(feedAt('08:00', [{ trip: 'wk-0800', calls: [{ sequence: 1, arrive: '08:02' }] }]), schedule, NOW);
    recorder.observe(feedAt('08:00:30', [{ trip: 'wk-0800', calls: [{ sequence: 1, skipped: true }] }]), schedule, NOW);
    recorder.observe(feedAt('08:05', []), schedule, NOW);
    assert.deepEqual(history.delays({ route: '95', stop: null, dayType: null, hour: null }).delays, []);
  });

  test('recorder ignores non-bus trips when recording observations', () => {
    const history = historyAt(tempFile());
    const recorder = createRecorder({ history });
    const railSchedule: Schedule = {
      ...schedule,
      tripTimes: (id) => {
        const found = schedule.tripTimes(id);
        return found ? { ...found, mode: 'o-train' } : null;
      },
    };
    recorder.observe(feedAt('08:00', [{ trip: 'wk-0800', calls: [{ sequence: 1, arrive: '08:02' }] }]), railSchedule, NOW);
    recorder.observe(feedAt('08:05', []), railSchedule, NOW);
    assert.deepEqual(history.delays({ route: '95', stop: null, dayType: null, hour: null }).delays, []);
  });

  test('history.record deduplicates repeated stop sequences inside a single batch', () => {
    const history = historyAt(tempFile());
    history.record(
      [
        {
          route: '95',
          date: 20270309,
          trip: 'dup',
          observations: [
            { sequence: 1, stop: '3009', scheduled: 8 * 3600, delay: 60 },
            { sequence: 1, stop: '3009', scheduled: 8 * 3600, delay: 120 },
          ],
        },
      ],
      NOW,
    );
    assert.deepEqual(history.delays({ route: '95', stop: null, dayType: null, hour: null }).delays, [60]);
  });

  test('remoteReliabilityUrl preserves subpath prefixes and agency', () => {
    assert.equal(remoteReliabilityUrl('https://example.test/ottawa', { route: '95' }), 'https://example.test/ottawa/api/reliability?route=95');
    assert.equal(remoteReliabilityUrl('https://example.test/ottawa/', { route: '95' }), 'https://example.test/ottawa/api/reliability?route=95');
    assert.equal(remoteReliabilityUrl('https://example.test/ottawa', { agency: 'sto', route: '15' }), 'https://example.test/ottawa/api/reliability?agency=sto&route=15');
    assert.equal(remoteReliabilityUrl('https://example.test', { route: '95', language: 'en' }), 'https://example.test/api/reliability?route=95');
    assert.equal(remoteReliabilityUrl('https://example.test', { route: '95', language: 'fr' }), 'https://example.test/api/reliability?route=95&language=fr');
  });
});
