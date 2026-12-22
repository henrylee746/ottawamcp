import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { createLiveFeed, mergeLiveFeeds } from '../src/live/live-feed.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import { createStoLiveFeed } from '../src/live/sto-feed.ts';
import { feedStatusSchema, readFeedStatus } from '../src/status.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { createUsageMeter } from '../src/usage.ts';
import { buildFixtureDb, fixtureTraffic } from './helpers.ts';
import { liveFeedBytes, unix, vehicleFeedBytes } from './live-feed-bytes.ts';

// The fixture timetable runs 2027-03-08 to 2027-11-10.
const at = (iso: string) => Temporal.Instant.from(iso);
const NOW = '07:55';
const clock = () => unix(NOW) * 1000;
const liveWith = (madeAt: string) =>
  createLiveFeed('key', async (kind) => (kind === 'trips' ? liveFeedBytes(madeAt, []) : vehicleFeedBytes(madeAt, [])), clock);
const usage = createUsageMeter();
const down = createTrafficFeeds(async () => {
  throw new Error('no network');
});

describe('readFeedStatus', () => {
  test('reports how old each live feed is and that the City feeds answer', async () => {
    const dbPath = await buildFixtureDb();
    const status = await readFeedStatus({
      dbPath,
      live: liveWith('07:54'),
      alerts: NO_SERVICE_ALERTS,
      traffic: fixtureTraffic().traffic,
      now: Temporal.Instant.fromEpochMilliseconds(clock()),
      usage,
    });
    assert.doesNotThrow(() => feedStatusSchema.parse(status));
    assert.deepEqual(status.liveTrips, { status: 'ok', asOf: '2027-03-09T12:54:00Z', ageSeconds: 60 });
    assert.deepEqual(status.liveBuses, { status: 'ok', asOf: '2027-03-09T12:54:00Z', ageSeconds: 60 });
    assert.equal(status.alerts.status, 'down');
    assert.deepEqual([status.roadEvents.status, status.parkAndRide.status], ['ok', 'ok']);
    assert.deepEqual(status.reliability, { tripsTracked: 0, observationsLastHour: 0, finishedWithObservationShare: null });
    assert.equal(status.disk.status, 'ok');
    assert.ok(status.disk.status === 'ok' && status.disk.freeBytes > 0 && status.disk.totalBytes >= status.disk.freeBytes);
  });

  test('includes recorder health when it is given', async () => {
    const status = await readFeedStatus({
      dbPath: await buildFixtureDb(),
      live: liveWith('07:54'),
      alerts: NO_SERVICE_ALERTS,
      traffic: fixtureTraffic().traffic,
      now: Temporal.Instant.fromEpochMilliseconds(clock()),
      usage,
      reliability: { tripsTracked: 3, observationsLastHour: 12, finishedWithObservationShare: 0.5 },
    });
    assert.deepEqual(status.reliability, { tripsTracked: 3, observationsLastHour: 12, finishedWithObservationShare: 0.5 });
  });

  test('says down, with the reason, for a feed that does not answer', async () => {
    const status = await readFeedStatus({
      dbPath: await buildFixtureDb(),
      live: createLiveFeed(undefined),
      alerts: NO_SERVICE_ALERTS,
      traffic: down,
      now: at('2027-03-09T12:55:00Z'),
      usage,
    });
    assert.deepEqual(status.liveTrips, { status: 'down', reason: 'No OC Transpo API key is set up on this server.' });
    assert.equal(status.roadEvents.status, 'down');
    assert.match(status.parkAndRide.status === 'down' ? status.parkAndRide.reason : '', /did not answer/);
  });

  test('reports each agency separately so a missing STO key is not hidden by OC Transpo', async () => {
    const ocTranspo = liveWith('07:54');
    const sto = createStoLiveFeed(undefined);
    const status = await readFeedStatus({
      dbPath: await buildFixtureDb(),
      live: mergeLiveFeeds([ocTranspo, sto]),
      liveAgencies: { ocTranspo, sto },
      alerts: NO_SERVICE_ALERTS,
      traffic: fixtureTraffic().traffic,
      now: Temporal.Instant.fromEpochMilliseconds(clock()),
      usage,
    });
    assert.doesNotThrow(() => feedStatusSchema.parse(status));
    assert.equal(status.liveTrips.status, 'ok');
    assert.equal(status.liveBuses.status, 'ok');
    assert.deepEqual(status.liveAgencies?.ocTranspo.trips, { status: 'ok', asOf: '2027-03-09T12:54:00Z', ageSeconds: 60 });
    assert.deepEqual(status.liveAgencies?.ocTranspo.buses, { status: 'ok', asOf: '2027-03-09T12:54:00Z', ageSeconds: 60 });
    assert.deepEqual(status.liveAgencies?.sto.trips, { status: 'down', reason: 'No STO API key is set up on this server.' });
    assert.deepEqual(status.liveAgencies?.sto.buses, { status: 'down', reason: 'No STO API key is set up on this server.' });
  });

  test('shows the HTTP code of a live feed that refuses, next to one that answers', async (t) => {
    t.mock.method(console, 'error', () => {});
    const ocTranspo = createLiveFeed(
      'key',
      async (kind) => {
        if (kind === 'trips') throw new Error('HTTP 400');
        return vehicleFeedBytes('07:54', []);
      },
      clock,
    );
    const sto = createStoLiveFeed(undefined);
    const status = await readFeedStatus({
      dbPath: await buildFixtureDb(),
      live: mergeLiveFeeds([ocTranspo, sto]),
      liveAgencies: { ocTranspo, sto },
      alerts: NO_SERVICE_ALERTS,
      traffic: fixtureTraffic().traffic,
      now: Temporal.Instant.fromEpochMilliseconds(clock()),
      usage,
    });
    assert.deepEqual(status.liveAgencies?.ocTranspo.trips, { status: 'down', reason: 'OC Transpo’s live feed did not answer: HTTP 400.' });
    assert.equal(status.liveAgencies?.ocTranspo.buses.status, 'ok');
  });

  test('the timetable is current, ends soon, ended or not started by the day', async () => {
    const dbPath = await buildFixtureDb();
    const timetable = async (now: string) =>
      (await readFeedStatus({ dbPath, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic: down, now: at(now), usage })).timetable;
    const field = (value: Awaited<ReturnType<typeof timetable>>) => ('daysLeft' in value ? [value.status, value.daysLeft] : [value.status]);
    assert.deepEqual(field(await timetable('2027-03-09T12:00:00Z')), ['current', 246]);
    assert.deepEqual(field(await timetable('2027-10-30T12:00:00Z')), ['ends-soon', 11]);
    assert.deepEqual(field(await timetable('2027-11-12T12:00:00Z')), ['ended', -2]);
    assert.deepEqual(field(await timetable('2027-03-01T12:00:00Z')), ['not-started', 254]);
  });

  test('a missing timetable file is reported, not thrown', async () => {
    const status = await readFeedStatus({
      dbPath: join(mkdtempSync(join(tmpdir(), 'ottawamcp-status-')), 'missing', 'gtfs.sqlite'),
      live: createLiveFeed(undefined),
      alerts: NO_SERVICE_ALERTS,
      traffic: down,
      now: at('2027-03-09T12:00:00Z'),
      usage,
    });
    assert.equal(status.timetable.status, 'missing');
    assert.equal(status.disk.status, 'unavailable');
    assert.ok(status.disk.status === 'unavailable' && status.disk.reason.length > 0);
  });
});
