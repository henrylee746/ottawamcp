import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { ToolError } from '../src/errors.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { createServerFactory } from '../src/server.ts';
import { stopSchedule, stopScheduleInput, stopScheduleOutput, stopScheduleText } from '../src/tools/stop-schedule.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { buildFixtureDb, fixtureSchedule } from './helpers.ts';
import { tinyCity } from './tiny-city.ts';

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

const NOW = Temporal.Instant.from('2027-03-09T12:55:00Z'); // Tue 07:55 in Ottawa

function day(input: Record<string, unknown>, on: Schedule = schedule) {
  return stopScheduleOutput.parse(stopSchedule({ schedule: on, now: NOW }, stopScheduleInput.parse(input)));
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

describe('stop_schedule', () => {
  test("lists the whole service day by route and destination, with the day's after-midnight runs last", () => {
    assert.deepEqual(day({ stop_code: '3009', date: '2027-03-09' }), {
      stop_code: '3009',
      stop_name: 'RIDEAU',
      date: '2027-03-09',
      note: 'Timetable times, not live predictions. Departures after midnight belong to this service day and come last. For live times, use next_departures.',
      groups: [
        { route: '1', mode: 'o-train', headsign: 'Blair', times: ['08:05'] },
        { route: '95', mode: 'bus', headsign: 'Barrhaven Centre', times: ['08:00', '23:50', '01:10'] },
      ],
      total: 4,
    });
  });

  test('defaults to today in Ottawa', () => {
    assert.equal(day({ stop_code: '3009' }).date, '2027-03-09');
  });

  test('follows calendar exceptions: a removed weekday service is gone and an added one runs', () => {
    assert.deepEqual(day({ stop_code: '3009', date: '2027-03-10' }).groups, [
      { route: '95', mode: 'bus', headsign: 'Barrhaven Centre', times: ['12:00'] },
    ]);
  });

  test('reads clock times from the service-day origin on the spring-forward day', () => {
    // Sun 2027-03-14: the service day starts at 23:00 EST on the 13th, so 01:30:00 in the timetable is 00:30.
    assert.deepEqual(day({ stop_code: '3009', date: '2027-03-14' }).groups, [
      { route: '1', mode: 'o-train', headsign: "Tunney's via Downtown", times: ['10:00'] },
      { route: '95', mode: 'bus', headsign: 'Barrhaven Centre', times: ['00:30'] },
    ]);
  });

  test('keeps only one route when asked', () => {
    const result = day({ stop_code: '3009', date: '2027-03-09', route: '95' });
    assert.deepEqual(result.groups.map((group) => group.route), ['95']);
    assert.equal(result.total, 3);
  });

  test('a day without service is an empty answer that says so, not an error', async () => {
    const city = await tinyCity({ stops: { A: [0, 0], B: [3000, 0] }, trips: [{ route: '7', calls: ['A 08:00', 'B 08:10'], service: 'tuesday' }] });
    assert.equal(day({ ...city.stop('A'), date: '2027-03-09' }, city.schedule).total, 1);
    const wednesday = day({ ...city.stop('A'), date: '2027-03-10' }, city.schedule);
    assert.deepEqual([wednesday.groups, wednesday.total], [[], 0]);
    assert.equal(wednesday.note, 'Nothing is scheduled at this stop on 2027-03-10.');
    const saturday = day({ stop_code: '3009', date: '2027-03-13', route: '1' });
    assert.deepEqual([saturday.groups, saturday.total], [[], 0]);
    assert.equal(saturday.note, 'Route 1 has nothing scheduled at this stop on 2027-03-13.');
  });

  test('rejects a stop, route or date it cannot answer for', () => {
    assert.equal(errorCode(() => day({ stop_code: '9999' })), 'UNKNOWN_STOP');
    assert.equal(errorCode(() => day({ stop_code: '3009', route: '7' })), 'UNKNOWN_ROUTE');
    assert.equal(errorCode(() => day({ stop_code: '3009', date: '2020-01-01' })), 'OUT_OF_FEED_RANGE');
    for (const date of ['2027-3-9', '2027-02-30', 'tomorrow', '2027-03-09T08:00']) {
      assert.equal(errorCode(() => day({ stop_code: '3009', date })), 'INVALID_INPUT', date);
    }
  });

  test('the text is one line per route and destination, in English or French', () => {
    const result = day({ stop_code: '3009', date: '2027-03-09' });
    assert.equal(
      stopScheduleText(result),
      [
        '3009 RIDEAU, 2027-03-09:',
        'O-Train 1 toward Blair: 08:05',
        'Route 95 toward Barrhaven Centre: 08:00 23:50 01:10',
        result.note,
      ].join('\n'),
    );
    const french = day({ stop_code: '3009', date: '2027-03-09', language: 'fr' });
    assert.equal(
      stopScheduleText(french, 'fr'),
      [
        '3009 RIDEAU, 2027-03-09 :',
        'O-Train 1 vers Blair : 08:05',
        'Ligne 95 vers Barrhaven Centre : 08:00 23:50 01:10',
        'Heures de l’horaire, et non prévisions en direct. Les départs après minuit font partie de cette journée de service et viennent en dernier. Pour les heures en direct, utilisez next_departures.',
      ].join('\n'),
    );
  });

  test('answers over the protocol, with errors in the language asked for', async () => {
    const server = createServerFactory({ dbPath: await buildFixtureDb(), traffic: createTrafficFeeds(async () => ({ events: [] })) })();
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'stop-schedule-test', version: '0.0.0' });
    await Promise.all([server.connect(serverEnd), client.connect(clientEnd)]);
    try {
      const tool = (await client.listTools()).tools.find(({ name }) => name === 'stop_schedule')!;
      assert.equal(tool.annotations?.readOnlyHint, true);
      const french = await client.callTool({ name: 'stop_schedule', arguments: { stop_code: '3009', date: '2027-03-09', language: 'fr' } });
      assert.notEqual(french.isError, true);
      assert.match(JSON.stringify(french.content), /Ligne 95 vers Barrhaven Centre : 08:00 23:50 01:10/);
      const bad = await client.callTool({ name: 'stop_schedule', arguments: { stop_code: '3009', date: 'demain', language: 'fr' } });
      assert.equal(bad.isError, true);
      assert.match(JSON.stringify(bad.content), /INVALID_INPUT: « demain » n’est pas une date AAAA-MM-JJ/);
    } finally {
      await client.close();
    }
  });
});
