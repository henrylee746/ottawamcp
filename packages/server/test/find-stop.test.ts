import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ToolError } from '../src/errors.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { findStop, findStopInput, findStopText } from '../src/tools/find-stop.ts';
import { fixtureSchedule } from './helpers.ts';

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

const codes = (query: string) =>
  findStop({ schedule }, findStopInput.parse({ query })).stops.map((stop) => `${stop.stop_code} ${stop.name}`);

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

  test('without a schedule database, names the command that builds it', () => {
    assert.throws(
      () => findStop({ schedule: null }, findStopInput.parse({ query: 'Rideau' })),
      (error) => error instanceof ToolError && error.code === 'NO_DATABASE' && error.message.includes('bun run build:gtfs'),
    );
  });
});
