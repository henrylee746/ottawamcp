import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Exclusion, excluding, type Service } from '../src/planner/exclusions.ts';
import type { ServiceDay } from '../src/planner/service-day.ts';
import { tinyCity } from './tiny-city.ts';

const TUESDAY = Temporal.PlainDate.from('2027-03-09');

async function timetable() {
  const city = await tinyCity({
    stops: { A: [0, 0], B: [3000, 0] },
    trips: ['7', 'L1', '612', '404', 'E1'].map((route, i) => ({ route, calls: [`A 08:0${i}`, `B 08:1${i}`] })),
  });
  return city.schedule.timetable();
}

function routesIn(routes: ReadonlyMap<number, Service>, day: ServiceDay): string[] {
  return day.lines.flatMap((line) => line.trips.map((trip) => routes.get(trip.route)!.route)).sort();
}

test('each kind of service leaves out its own routes and keeps the others', async () => {
  const { network, routes, serviceDay } = await timetable();
  const day = serviceDay(TUESDAY, null);
  const kept = (exclude: Exclusion[]) => routesIn(routes, excluding(network, routes, day, exclude));
  assert.deepEqual(kept([]), ['404', '612', '7', 'E1', 'L1']);
  assert.deepEqual(kept(['school']), ['404', '7', 'E1', 'L1']);
  assert.deepEqual(kept(['special_event']), ['612', '7', 'E1', 'L1']);
  assert.deepEqual(kept(['sto']), ['404', '612', '7', 'E1', 'L1']);
  assert.deepEqual(kept(['school', 'special_event']), ['7', 'E1', 'L1']);
});

test('school and special_event cover OC Transpo buses only, not STO routes with the same numbers', async () => {
  const { network, routes, serviceDay } = await timetable();
  const day = serviceDay(TUESDAY, null);
  const sto = new Map([...routes].map(([id, service]) => [id, { ...service, agency: 'sto' as const }]));
  assert.deepEqual(routesIn(sto, excluding(network, sto, day, ['school', 'special_event'])), ['404', '612', '7', 'E1', 'L1']);
  assert.deepEqual(routesIn(sto, excluding(network, sto, day, ['sto'])), []);
});

test('nothing to exclude gives the same day back, and the same exclusions in any order give the same day', async () => {
  const { network, routes, serviceDay } = await timetable();
  const day = serviceDay(TUESDAY, null);
  assert.equal(excluding(network, routes, day, []), day);
  assert.equal(excluding(network, routes, day, ['school', 'sto']), excluding(network, routes, day, ['sto', 'school', 'sto']));
});
