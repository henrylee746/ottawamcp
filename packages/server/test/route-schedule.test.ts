import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import { decodePolyline } from '../src/polyline.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { routeSchedule, routeScheduleInput, routeScheduleMeta, routeScheduleOutput, routeScheduleText } from '../src/tools/route-schedule.ts';
import { fixtureSchedule } from './helpers.ts';
import { tinyCity } from './tiny-city.ts';

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

const NOW = Temporal.Instant.from('2027-03-09T12:55:00Z'); // Tue 07:55 in Ottawa
const NOTE = 'Timetable times, not live predictions. Each time is when a trip leaves its first stop. Departures after midnight belong to this service day and come last.';
const RIDEAU = { name: 'RIDEAU', stop_code: '3009' };
const BANK = { name: 'BANK / RIDEAU', stop_code: '1234' };

function day(input: Record<string, unknown>, on: Schedule = schedule) {
  return routeScheduleOutput.parse(routeSchedule({ schedule: on, now: NOW }, routeScheduleInput.parse(input)).result);
}

function errorCode(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error.code;
    throw error;
  }
  assert.fail('expected a ToolError');
}

describe('route_schedule', () => {
  test("lists every trip of the day by direction, with the day's after-midnight trips last", () => {
    assert.deepEqual(day({ route: '95', date: '2027-03-09' }), {
      route: '95',
      agency: 'oc-transpo',
      mode: 'bus',
      name: 'Barrhaven Centre <> Trim',
      date: '2027-03-09',
      note: NOTE,
      directions: [
        { headsign: 'Barrhaven Centre', from: RIDEAU, to: BANK, times: ['08:00', '01:10'] },
        { headsign: 'Barrhaven Centre', from: RIDEAU, to: RIDEAU, times: ['09:00', '23:50'] },
      ],
      trips: 4,
    });
  });

  test('defaults to today in Ottawa', () => {
    assert.equal(day({ route: '95' }).date, '2027-03-09');
  });

  test('finds a route under each of its route ids, with the destination shown at the first stop', () => {
    const weekday = day({ route: '1', date: '2027-03-09' });
    assert.deepEqual([weekday.mode, weekday.name], ['o-train', "Blair <> Tunney's Pasture"]);
    assert.deepEqual(weekday.directions, [{ headsign: 'Blair', from: RIDEAU, to: BANK, times: ['08:05'] }]);
    assert.deepEqual(day({ route: '1', date: '2027-03-14' }).directions, [
      { headsign: "Tunney's via Downtown", from: RIDEAU, to: RIDEAU, times: ['10:00'] },
    ]);
  });

  test('reads clock times from the service-day origin on the spring-forward day', () => {
    assert.deepEqual(day({ route: '95', date: '2027-03-14' }).directions.map((direction) => direction.times), [['00:30']]);
  });

  test('gives short-turn and reverse trips their own direction, the busiest first', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [3000, 0], C: [6000, 0] },
      trips: [
        { route: '7', calls: ['A 08:00', 'B 08:10', 'C 08:20'] },
        { route: '7', calls: ['C 08:30', 'B 08:40', 'A 08:50'] },
        { route: '7', calls: ['A 09:00', 'B 09:10'] },
        { route: '7', calls: ['A 10:00', 'B 10:10', 'C 10:20'] },
      ],
    });
    const end = (name: string) => ({ name, stop_code: city.stop(name).stop_code });
    const result = day({ route: '7', date: '2027-03-09' }, city.schedule);
    assert.deepEqual(
      result.directions.map(({ from, to, times }) => ({ from, to, times })),
      [
        { from: end('A'), to: end('C'), times: ['08:00', '10:00'] },
        { from: end('C'), to: end('A'), times: ['08:30'] },
        { from: end('A'), to: end('B'), times: ['09:00'] },
      ],
    );
    assert.equal(result.trips, 4);
  });

  test('a day without service is an empty answer that says so, not an error', () => {
    const saturday = day({ route: '1', date: '2027-03-13' });
    assert.deepEqual([saturday.directions, saturday.trips], [[], 0]);
    assert.equal(saturday.note, 'Route 1 has no trips scheduled on 2027-03-13.');
  });

  test('rejects a route the agency does not run, and a date it cannot answer for', () => {
    assert.equal(errorCode(() => day({ route: '7' })), 'UNKNOWN_ROUTE');
    assert.equal(errorCode(() => day({ route: '95', agency: 'sto' })), 'UNKNOWN_ROUTE');
    assert.equal(errorCode(() => day({ route: '95', date: '2020-01-01' })), 'OUT_OF_FEED_RANGE');
    assert.equal(errorCode(() => day({ route: '95', date: '9 March 2027' })), 'INVALID_INPUT');
  });

  test('the text is one line per direction, in English or French', () => {
    assert.equal(
      routeScheduleText(day({ route: '95', date: '2027-03-09' })),
      [
        'Route 95, Barrhaven Centre <> Trim, 2027-03-09:',
        'Toward Barrhaven Centre, RIDEAU (3009) to BANK / RIDEAU (1234): 08:00 01:10',
        'Toward Barrhaven Centre, RIDEAU (3009) to RIDEAU (3009): 09:00 23:50',
        NOTE,
      ].join('\n'),
    );
    assert.equal(
      routeScheduleText(day({ route: '1', date: '2027-03-09', language: 'fr' }), 'fr'),
      [
        "O-Train 1, Blair <> Tunney's Pasture, 2027-03-09 :",
        'Vers Blair, de RIDEAU (3009) à BANK / RIDEAU (1234) : 08:05',
        'Heures de l’horaire, et non prévisions en direct. Chaque heure est le départ d’un voyage à son premier arrêt. Les départs après minuit font partie de cette journée de service et viennent en dernier.',
      ].join('\n'),
    );
  });

  test('returns ordered stops and an encoded polyline for each direction in _meta', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [1000, 0], C: [2000, 0] },
      trips: [
        { route: '7', calls: ['A 08:00', 'B 08:05', 'C 08:10'], along: [[0, 0], [500, 200], [1000, 0], [2000, 0]] },
        { route: '7', calls: ['A 09:00', 'B 09:05', 'C 09:10'] },
        { route: '7', calls: ['C 08:30', 'B 08:35', 'A 08:40'] },
      ],
    });
    const { result, meta } = routeSchedule({ schedule: city.schedule, now: NOW }, routeScheduleInput.parse({ route: '7', date: '2027-03-09' }));
    const parsedMeta = routeScheduleMeta.parse(meta);
    assert.equal(parsedMeta['ottawamcp/directions'].length, result.directions.length);
    const first = parsedMeta['ottawamcp/directions'][0]!;
    assert.deepEqual(
      first.stops.map((stop) => stop.name),
      ['A', 'B', 'C'],
    );
    assert.ok(decodePolyline(first.path).length >= 3);
    const reverse = parsedMeta['ottawamcp/directions'][1]!;
    assert.deepEqual(
      reverse.stops.map((stop) => stop.name),
      ['C', 'B', 'A'],
    );
  });
});
