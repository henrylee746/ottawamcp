import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { createReliabilityHistory } from '../src/reliability/history.ts';
import { createValidationTracker, interpolateStopArrival, projectOntoShape } from '../src/reliability/validate.ts';
import { importGtfs } from '../src/schedule/import.ts';
import { openSchedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';

const NOW = Temporal.Instant.from('2027-03-09T14:00:00Z');
const unix = (clock: string) => Temporal.Instant.from(`2027-03-09T${clock}-05:00`).epochMilliseconds / 1000;

async function shapedSchedule() {
  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-validate-gtfs-'));
  writeFileSync(join(dir, 'agency.txt'), 'agency_id,agency_name,agency_url,agency_timezone\nOC,OC Transpo,https://octranspo.com,America/Toronto\n');
  // Stops spaced ~500 m apart along a straight eastbound line at lat 45.42.
  writeFileSync(
    join(dir, 'stops.txt'),
    [
      'stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code,wheelchair_boarding',
      'S1,3009,START,45.42,-75.7000,0,,,1',
      'S2,3010,MID,45.42,-75.6936,0,,,1',
      'S3,3011,END,45.42,-75.6872,0,,,1',
    ].join('\n'),
  );
  writeFileSync(join(dir, 'routes.txt'), 'route_id,route_short_name,route_long_name,route_type\n7,7,St-Laurent,3\n95,95,Barrhaven,3\n');
  writeFileSync(
    join(dir, 'calendar.txt'),
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20270301,20270331\n',
  );
  writeFileSync(
    join(dir, 'shapes.txt'),
    [
      'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
      'SH1,45.42,-75.7000,1',
      'SH1,45.42,-75.6872,2',
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'trips.txt'),
    [
      'route_id,service_id,trip_id,trip_headsign,shape_id,wheelchair_accessible',
      '7,WK,t7-0800,East,SH1,1',
      '95,WK,t95-0900,East,SH1,1',
    ].join('\n'),
  );
  writeFileSync(
    join(dir, 'stop_times.txt'),
    [
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type',
      't7-0800,08:00:00,08:00:00,S1,1,0,0',
      't7-0800,08:05:00,08:05:00,S2,2,0,0',
      't7-0800,08:10:00,08:10:00,S3,3,0,0',
      't95-0900,09:00:00,09:00:00,S1,1,0,0',
      't95-0900,09:05:00,09:05:00,S2,2,0,0',
      't95-0900,09:10:00,09:10:00,S3,3,0,0',
    ].join('\n'),
  );
  const dbPath = join(mkdtempSync(join(tmpdir(), 'ottawamcp-validate-db-')), 'gtfs.sqlite');
  await importGtfs([{ agency: 'oc-transpo', source: directorySource(dir) }], dbPath);
  return openSchedule(dbPath)!;
}

describe('delay validation', () => {
  test('interpolates arrival between positions straddling a stop along the trip shape', () => {
    const shape = [{ lat: 45.42, lon: -75.7 }, { lat: 45.42, lon: -75.6872 }];
    const mid = projectOntoShape({ lat: 45.42, lon: -75.6936 }, shape)!;
    assert.ok(mid.distance < 1);
    const arrival = interpolateStopArrival(
      [
        { seenAt: 100, metres: mid.metres - 200 },
        { seenAt: 140, metres: mid.metres + 200 },
      ],
      mid.metres,
    );
    assert.equal(Math.round(arrival!), 120);
  });

  test('reports recorded, matched, and unmatched counts plus route and hour breakdowns and 50m comparison', async () => {
    const schedule = await shapedSchedule();
    const history = createReliabilityHistory(join(mkdtempSync(join(tmpdir(), 'ottawamcp-val-hist-')), 'reliability.sqlite'), { write: true });
    try {
      // 4 recorded observations inside the 08:00-09:15 window, plus 1 outside the window (at 07:00).
      history.record(
        [
          {
            route: '7',
            date: 20270309,
            trip: 't7-0800',
            observations: [
              // Scheduled 08:00, delay +60s -> passed 08:01:00
              { sequence: 1, stop: '3009', scheduled: 8 * 3600, delay: 60 },
              // Scheduled 08:05, delay +120s -> passed 08:07:00 (bus jumps past S2 >50 m away!)
              { sequence: 2, stop: '3010', scheduled: 8 * 3600 + 300, delay: 120 },
              // Scheduled 08:10, delay +120s -> passed 08:12:00 (no position seen near S3 -> unmatched)
              { sequence: 3, stop: '3011', scheduled: 8 * 3600 + 600, delay: 120 },
            ],
          },
          {
            route: '95',
            date: 20270309,
            trip: 't95-0900',
            observations: [
              // Outside watched window (07:50 < 08:00).
              { sequence: 1, stop: '3009', scheduled: 7 * 3600 + 3000, delay: 0 },
              // Inside watched window: scheduled 09:05, delay +180s -> passed 09:08:00
              { sequence: 2, stop: '3010', scheduled: 9 * 3600 + 300, delay: 180 },
            ],
          },
        ],
        NOW,
      );

      const tracker = createValidationTracker(schedule);
      tracker.observe([
        // Route 7 at S1 within 50 m at 08:01:00 (diff 0s vs recorded +60s)
        { trip: { id: 't7-0800', date: 20270309, route: '7', relationship: 0 }, number: '1', location: { lat: 45.42, lon: -75.7 }, bearing: 90, seenAt: unix('08:01:00') },
        // Route 7 straddling S2 (-75.6936): ~200m before S2 at 08:06:30 and ~200m past S2 at 08:07:30 -> interpolated 08:07:00 (diff 0s), while neither is within 50 m!
        { trip: { id: 't7-0800', date: 20270309, route: '7', relationship: 0 }, number: '1', location: { lat: 45.42, lon: -75.6962 }, bearing: 90, seenAt: unix('08:06:30') },
        { trip: { id: 't7-0800', date: 20270309, route: '7', relationship: 0 }, number: '1', location: { lat: 45.42, lon: -75.6910 }, bearing: 90, seenAt: unix('08:07:30') },
        // Route 95 within 50 m of S2 at 09:07:00 (measured +120s vs recorded +180s -> diff 60s)
        { trip: { id: 't95-0900', date: 20270309, route: '95', relationship: 0 }, number: '2', location: { lat: 45.42, lon: -75.6936 }, bearing: 90, seenAt: unix('09:07:00') },
        // A bus of route 8 at S3 under route 7's trip id.
        { trip: { id: 't7-0800', date: 20270309, route: '8', relationship: 0 }, number: '3', location: { lat: 45.42, lon: -75.6872 }, bearing: 90, seenAt: unix('08:12:00') },
      ]);

      const report = tracker.report(history, { startSec: unix('08:00:00'), endSec: unix('09:15:00') });
      assert.equal(report.recordedObservations, 4);
      assert.equal(report.matchedObservations, 3);
      assert.equal(report.unmatchedObservations, 1);
      assert.equal(report.unmatchedShare, 0.25);
      // 50 m proximity missed S2 on route 7 (matched only 2 of 4).
      assert.equal(report.near50m.matchedObservations, 2);
      assert.equal(report.near50m.unmatchedShare, 0.5);

      assert.deepEqual(
        report.byRoute.map((r) => [r.route, r.recordedObservations, r.matchedObservations, r.unmatchedShare]),
        [
          ['7', 3, 2, 0.333],
          ['95', 1, 1, 0],
        ],
      );
      assert.deepEqual(
        report.byHour.map((h) => [h.hour, h.recordedObservations, h.matchedObservations, h.medianAbsSeconds]),
        [
          [8, 3, 2, 0],
          [9, 1, 1, 60],
        ],
      );
    } finally {
      history.close();
      schedule.close();
    }
  });

  test('loop stop does not record first visit time for the return visit, and out-of-order samples stay sorted', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-validate-loop-'));
    writeFileSync(join(dir, 'agency.txt'), 'agency_id,agency_name,agency_url,agency_timezone\nOC,OC Transpo,https://octranspo.com,America/Toronto\n');
    writeFileSync(
      join(dir, 'stops.txt'),
      [
        'stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type,parent_station,platform_code,wheelchair_boarding',
        'S1,3009,START,45.42,-75.7000,0,,,1',
        'S2,3010,MID,45.42,-75.6900,0,,,1',
      ].join('\n'),
    );
    writeFileSync(join(dir, 'routes.txt'), 'route_id,route_short_name,route_long_name,route_type\n7,7,Loop,3\n');
    writeFileSync(
      join(dir, 'calendar.txt'),
      'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nWK,1,1,1,1,1,0,0,20270301,20270331\n',
    );
    writeFileSync(
      join(dir, 'shapes.txt'),
      ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', 'SH1,45.42,-75.7000,1', 'SH1,45.42,-75.6900,2', 'SH1,45.42,-75.7000,3'].join('\n'),
    );
    writeFileSync(join(dir, 'trips.txt'), 'route_id,service_id,trip_id,trip_headsign,shape_id,wheelchair_accessible\n7,WK,loop-1,Loop,SH1,1\n');
    writeFileSync(
      join(dir, 'stop_times.txt'),
      [
        'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type',
        'loop-1,08:00:00,08:00:00,S1,1,0,0',
        'loop-1,08:20:00,08:20:00,S2,2,0,0',
        'loop-1,08:45:00,08:45:00,S1,3,0,0',
      ].join('\n'),
    );
    const dbPath = join(mkdtempSync(join(tmpdir(), 'ottawamcp-validate-loop-db-')), 'gtfs.sqlite');
    await importGtfs([{ agency: 'oc-transpo', source: directorySource(dir) }], dbPath);
    const schedule = openSchedule(dbPath)!;
    const history = createReliabilityHistory(join(mkdtempSync(join(tmpdir(), 'ottawamcp-val-loop-hist-')), 'reliability.sqlite'), { write: true });
    try {
      history.record(
        [
          {
            route: '7',
            date: 20270309,
            trip: 'loop-1',
            observations: [
              { sequence: 1, stop: '3009', scheduled: 8 * 3600, delay: 0 },
              { sequence: 3, stop: '3009', scheduled: 8 * 3600 + 45 * 60, delay: 0 },
            ],
          },
        ],
        NOW,
      );
      const tracker = createValidationTracker(schedule);
      // Out-of-order samples: return visit arrives first at 08:45, then early visit at 08:00.
      tracker.observe([
        { trip: { id: 'loop-1', date: 20270309, route: '7', relationship: 0 }, number: '1', location: { lat: 45.42, lon: -75.7 }, bearing: 90, seenAt: unix('08:45:00') },
        { trip: { id: 'loop-1', date: 20270309, route: '7', relationship: 0 }, number: '1', location: { lat: 45.42, lon: -75.7 }, bearing: 90, seenAt: unix('08:00:00') },
      ]);
      const report = tracker.report(history, { startSec: unix('07:55:00'), endSec: unix('08:50:00') });
      assert.equal(report.near50m.matchedObservations, 2);
      assert.equal(report.near50m.medianAbsSeconds, 0);
      assert.equal(report.matchedObservations, 2);
      assert.equal(report.medianAbsSeconds, 0);
    } finally {
      history.close();
      schedule.close();
    }
  });
});
