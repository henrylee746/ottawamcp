import assert from 'node:assert/strict';
import { test } from 'node:test';
import { passages, summarise, type Capture } from '../scripts/sto-offset.ts';
import type { TripTimes } from '../src/schedule/schedule.ts';
import { liveFeedBytes, unix, vehicleFeedBytes } from './live-feed-bytes.ts';

const EIGHT = 8 * 3600;
const LON = [-75.7, -75.695, -75.69, -75.685];
const times: TripTimes = {
  agency: 'sto',
  route: '400',
  mode: 'bus',
  start: EIGHT,
  calls: new Map(LON.map((_, i) => [i + 1, { stop: null, stopId: `S${i + 1}`, arrive: EIGHT + i * 300, depart: EIGHT + i * 300 }])),
};

test('finds how much later STO’s times are than the passages its positions show', () => {
  const clock = (seconds: number) => Temporal.Instant.fromEpochMilliseconds(seconds * 1000).toZonedDateTimeISO('America/Toronto').toPlainTime().toString({ smallestUnit: 'second' });
  const captures: Capture[] = [];
  // The bus leaves on time and reaches a stop every 5 minutes. STO's times for the stops are 60 s later than that.
  const listed = LON.map((_, i) => ({ stop: `S${i + 1}`, depart: clock(unix('08:00:00') + i * 300 + 60) }));
  for (let at = unix('07:58:00'); at <= unix('08:17:00'); at += 30) {
    const travelled = Math.max(0, (at - unix('08:00:00')) / 300);
    const heading = Math.min(LON.length, Math.max(1, Math.ceil(travelled) + 1));
    captures.push({ file: 'trip', fetchedAt: at + 5, bytes: liveFeedBytes(clock(at), [{ trip: 't1', date: '', calls: listed }]) });
    captures.push({
      file: 'vehicule',
      fetchedAt: at + 5,
      bytes: vehicleFeedBytes(clock(at), [{ trip: 't1', date: '', route: '400', number: '1', latitude: 45.42, longitude: -75.7 + travelled * 0.005, seen: clock(at), stop: `S${heading}` }]),
    });
  }

  const result = passages(captures, {
    timezone: 'America/Toronto',
    tripTimes: () => times,
    tripShape: () => ({ points: LON.map((lon) => ({ lat: 45.42, lon })), stopMetres: new Map(LON.map((lon, i) => [i + 1, i * 390])) }),
  });
  const report = summarise(result);
  assert.ok(Math.abs(report.feedDepartMinusShape!.median - 60) <= 5, JSON.stringify(report.feedDepartMinusShape));
  assert.ok(Math.abs(report.feedDepartMinusNextStop!.median - 60) <= 15, JSON.stringify(report.feedDepartMinusNextStop));
  assert.equal(report.feedAgeAtFetch!.median, 5);
  assert.equal(report.firstStops.feed!.median, 60);
});
