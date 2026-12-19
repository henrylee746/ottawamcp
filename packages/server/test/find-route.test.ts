import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type { Schedule } from '../src/schedule/schedule.ts';
import { findRoute, findRouteInput, findRouteText } from '../src/tools/find-route.ts';
import { fixtureSchedule } from './helpers.ts';

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

const search = (input: Record<string, unknown>) => findRoute({ schedule }, findRouteInput.parse(input)).routes.map((route) => route.route);
const find = (query: string, limit?: number) => findRoute({ schedule }, findRouteInput.parse({ query, limit })).routes;

describe('find_route', () => {
  test('a route number returns the route with its name and the destinations its trips display', () => {
    assert.deepEqual(find('95'), [
      { route: '95', agency: 'oc-transpo', mode: 'bus', name: 'Barrhaven Centre <> Trim', headsigns: ['Barrhaven Centre'] },
    ]);
  });

  test('a route whose timetable lists it under several route ids is one route', () => {
    const lines = find('1');
    assert.equal(lines.length, 1);
    assert.equal(lines[0]!.mode, 'o-train');
    assert.equal(lines[0]!.name, "Blair <> Tunney's Pasture");
    assert.deepEqual(lines[0]!.headsigns, ['Blair', "Tunney's Pasture"]);
  });

  test('"Route 95", "bus 95" and "O-Train 1" mean the number', () => {
    assert.deepEqual(find('Route 95').map((route) => route.route), ['95']);
    assert.deepEqual(find('bus 95').map((route) => route.route), ['95']);
    assert.deepEqual(find('O-Train 1').map((route) => route.route), ['1']);
  });

  test('words from a name or a destination find the routes that go there, ignoring case, accents and word order', () => {
    assert.deepEqual(find('trim barrhaven').map((route) => route.route), ['95']);
    assert.deepEqual(find('TUNNEYS pasture').map((route) => route.route), ['1']);
    assert.deepEqual(find('blair').map((route) => route.route), ['1']);
  });

  test('"O-Train" and "O-Train line" find every O-Train line, and no bus', () => {
    assert.deepEqual(search({ query: 'O-Train' }), ['1']);
    assert.deepEqual(search({ query: 'o-train line' }), ['1']);
  });

  test('mode alone lists every route of that mode, in number order', () => {
    assert.deepEqual(search({ mode: 'o-train' }), ['1']);
    assert.deepEqual(search({ mode: 'bus' }), ['95']);
  });

  test('mode narrows a query to routes of that mode', () => {
    assert.deepEqual(search({ query: 'Barrhaven', mode: 'bus' }), ['95']);
    assert.deepEqual(search({ query: 'Barrhaven', mode: 'o-train' }), []);
  });

  test('a call with neither a query nor a mode is rejected', () => {
    assert.equal(findRouteInput.safeParse({}).success, false);
    assert.equal(findRouteInput.safeParse({ query: '  ' }).success, false);
  });

  test('a query that matches nothing gives an empty list', () => {
    assert.deepEqual(find('zzz'), []);
    assert.equal(findRouteText({ routes: [], sto_credit: null }), 'No routes matched.');
  });

  test('the text names the agency and the two ends', () => {
    assert.equal(
      findRouteText({ routes: find('95'), sto_credit: null }),
      '95 (OC Transpo): Barrhaven Centre <> Trim. Destinations shown: Barrhaven Centre.',
    );
  });

  test('limit caps the list', () => {
    assert.equal(find('b', 1).length, 1);
  });
});
