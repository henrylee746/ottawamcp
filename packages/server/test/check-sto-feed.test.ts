import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createStoCheck, departureFrom, type CheckSchedule } from '../scripts/sto-feed-check.ts';
import type { LiveCall, LiveTrips } from '../src/live/trip-updates.ts';
import { createReliabilityHistory } from '../src/reliability/history.ts';
import type { TripTimes } from '../src/schedule/schedule.ts';

const unix = (clock: string) => Temporal.Instant.from(`2027-03-09T${clock}-05:00`).epochMilliseconds / 1000;
const EIGHT = 8 * 3600;
const LON = [-75.7, -75.695, -75.69, -75.685, -75.68];
const times: TripTimes = {
  agency: 'sto',
  route: '400',
  mode: 'bus',
  start: EIGHT,
  calls: new Map(LON.map((_, i) => [i + 1, { stop: null, stopId: `S${i + 1}`, arrive: EIGHT + i * 300, depart: EIGHT + i * 300 }])),
};
const schedule: CheckSchedule = {
  timezone: 'America/Toronto',
  tripTimes: () => times,
  tripShape: () => ({ points: LON.map((lon) => ({ lat: 45.42, lon })), stopMetres: new Map(LON.map((lon, i) => [i + 1, (i * 1560) / 4])) }),
  dayType: () => 'weekday',
};

test('counts why passed stops went unrecorded and compares the rest with the buses', () => {
  const history = createReliabilityHistory(join(mkdtempSync(join(tmpdir(), 'ottawamcp-sto-check-test-')), 'r.sqlite'), { write: true });
  const check = createStoCheck(schedule, history);
  // Each bus is on schedule. The feed predicts it 30 s late, lists stops only until it passes, and never names stop 3.
  for (let at = unix('07:58:00'); at <= unix('08:30:00'); at += 60) {
    const byStop = new Map<string, LiveCall[]>();
    for (const [sequence, call] of times.calls) {
      const due = unix('08:00:00') + (call.depart - EIGHT) + 30;
      if (sequence !== 3 && due > at) byStop.set(call.stopId!, [{ arrive: due, depart: due, skipped: false }]);
    }
    const feed: LiveTrips = { at, extras: [], byDate: new Map([[0, new Map(byStop.size > 0 ? [['sto:t1', { kind: 'running', calls: new Map(), byStop }]] : [])]]) };
    check.trips(feed, Temporal.Instant.fromEpochMilliseconds(at * 1000));
    const travelled = Math.min(4, Math.max(0, (at - unix('08:00:00')) / 300));
    check.buses([{ trip: { liveId: 'sto:t1', date: 0, relationship: 0 } as never, number: '1', location: { lat: 45.42, lon: -75.7 + travelled * 0.005 }, bearing: null, seenAt: at }]);
  }

  const report = check.report();
  assert.equal(report.passedStops.fates.neverInFeed, 1);
  assert.equal(report.passedStops.total, report.passedStops.fates.recorded + 1);
  assert.ok(report.accuracy.compared >= 3);
  assert.ok(Math.abs(report.accuracy.medianSignedSeconds! - 30) <= 5, String(report.accuracy.medianSignedSeconds));
  assert.equal(report.accuracy.bandDisagreement, 0);
  history.close();
});

test('a bus waiting at its first stop is measured when it leaves, not when it is first seen', () => {
  const samples = [
    { seenAt: 0, metres: 0 },
    { seenAt: 300, metres: 0 },
    { seenAt: 330, metres: 20 },
    { seenAt: 360, metres: 200 },
  ];
  assert.equal(departureFrom(samples, 0), 345);
  assert.equal(departureFrom(samples.slice(0, 3), 0), null, 'not seen leaving');
  assert.equal(departureFrom(samples.slice(3), 0), null, 'not seen at the stop');
});
