import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import type { Schedule, StopSummary } from '../src/schedule/schedule.ts';
import { isStopCode } from '../src/schedule/stop-code.ts';
import { findStop, findStopInput, findStopText } from '../src/tools/find-stop.ts';
import { fixtureSchedule } from './helpers.ts';

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

const codes = (query: string, stops: Schedule = schedule) =>
  findStop({ schedule: stops }, findStopInput.parse({ query })).stops.map((stop) => `${stop.stop_code} ${stop.name}`);

/** The fixture has no Saint-Laurent or Laurier stop, so these tests hold the names the timetable prints. */
function withStops(extra: readonly (readonly [code: string, name: string])[]): Schedule {
  const added: StopSummary[] = extra.map(([code, name]) => {
    if (!isStopCode(code)) throw new Error(code);
    return { code, name, location: { lat: 45.42, lon: -75.69 }, routes: [], wheelchair: 'unknown' };
  });
  const stops = [...schedule.stops, ...added];
  const byCode = new Map(stops.map((stop) => [stop.code, stop]));
  return { ...schedule, stops, stop: (code) => byCode.get(code) };
}

describe('find_stop', () => {
  test('a stop code returns one entry for the whole station, with every route serving its platforms', () => {
    assert.deepEqual(findStop({ schedule }, findStopInput.parse({ query: '3009' })).stops, [
      {
        stop_code: '3009',
        name: 'RIDEAU',
        latitude: 45.426257,
        longitude: -75.691585,
        routes: [
          { route: '1', mode: 'o-train' },
          { route: '95', mode: 'bus' },
        ],
        wheelchair_boarding: 'yes',
      },
    ]);
  });

  test('says whether a stop takes a wheelchair, leaving it unknown where the timetable does not say', () => {
    const access = (query: string) => findStop({ schedule }, findStopInput.parse({ query })).stops.map((stop) => stop.wheelchair_boarding);
    // Rideau's platforms leave it blank or 0, so they take the station's yes.
    assert.deepEqual([access('3009'), access('1234'), access('5555')], [['yes'], ['no'], ['unknown']]);
    assert.match(findStopText(findStop({ schedule }, findStopInput.parse({ query: '1234' }))), /\(wheelchair boarding: no\)$/);
  });

  test('matches names regardless of word order and case', () => {
    assert.deepEqual(codes('Rideau Bank'), ['1234 BANK / RIDEAU']);
  });

  test('matches names regardless of accents and apostrophes', () => {
    assert.deepEqual(codes('hotel de ville'), ["5555 DU PORTAGE / DE L' HÔTEL-DE-VILLE"]);
    assert.deepEqual(codes('Hôtel-de-Ville'), ["5555 DU PORTAGE / DE L' HÔTEL-DE-VILLE"]);
  });

  test('matches word prefixes, ranking whole-word matches first', () => {
    assert.deepEqual(codes('ride'), ['3009 RIDEAU', '1234 BANK / RIDEAU']);
    assert.deepEqual(codes('rideau'), ['3009 RIDEAU', '1234 BANK / RIDEAU']);
  });

  test('leaves out stops riders cannot look up by code', () => {
    assert.deepEqual(codes('Eddy'), []);
  });

  test('matches saint, west and ouest to the letters the stop name prints', () => {
    const stops = withStops([
      ['1001', 'ST-LAURENT'],
      ['1002', 'BRONSON / LAURIER W ~ BRONSON / LAURIER O'],
    ]);
    const laurent = '1001 ST-LAURENT';
    const laurier = '1002 BRONSON / LAURIER W ~ BRONSON / LAURIER O';
    assert.deepEqual(codes('Saint-Laurent', stops), [laurent]);
    assert.deepEqual(codes('Saint Laurent', stops), [laurent]);
    assert.deepEqual(codes('St-Laurent', stops), [laurent]);
    assert.deepEqual(codes('Laurier West', stops), [laurier]);
    assert.deepEqual(codes('Laurier Ouest', stops), [laurier]);
    assert.deepEqual(codes('Bronson Laurier West', stops), [laurier]);
    assert.deepEqual(codes('Laurier W', stops), [laurier]);
    assert.deepEqual(codes('Laurier O', stops), [laurier]);
    const elsewhere = withStops([
      ['1003', 'WOODROFFE'],
      ['1004', 'STREET'],
    ]);
    assert.deepEqual(codes('west', elsewhere), []);
    assert.deepEqual(codes('saint', elsewhere), []);
    assert.deepEqual(codes('east'), []);
  });

  test('finds a stop from its code plus its own name, and station does not hide it', () => {
    assert.deepEqual(codes('3009 RIDEAU'), ['3009 RIDEAU']);
    assert.deepEqual(codes('1234 Rideau'), ['1234 BANK / RIDEAU']);
    assert.deepEqual(codes('Rideau station'), ['3009 RIDEAU', '1234 BANK / RIDEAU']);
    assert.deepEqual(codes('Rideau Bank station'), ['1234 BANK / RIDEAU']);
  });

  test('one to three digits list stop codes that start with them', () => {
    const stops = withStops([
      ['7771', 'ONE'],
      ['7772', 'TWO'],
      ['7780', 'TEN'],
    ]);
    assert.deepEqual(codes('777', stops), ['7771 ONE', '7772 TWO']);
    assert.deepEqual(codes('77', stops), ['7771 ONE', '7772 TWO', '7780 TEN']);
  });

  test('an extra word that is not part of the stop does not match it', () => {
    assert.deepEqual(codes('Rideau pizza'), []);
    assert.deepEqual(codes('3009 pizza'), []);
    assert.deepEqual(codes('station'), []);
  });

  test('without a schedule database, names the command that builds it', () => {
    assert.throws(
      () => findStop({ schedule: null }, findStopInput.parse({ query: 'Rideau' })),
      (error) => error instanceof ToolError && error.code === 'NO_DATABASE' && error.message.includes('bun run build:gtfs'),
    );
  });
});
