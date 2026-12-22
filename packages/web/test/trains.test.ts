import assert from 'node:assert/strict';
import test from 'node:test';
import type { ScheduledTrain } from '@ottawamcp/server';
import { handleTrains } from '../src/tools/trains.ts';
import { onDeviceClock, runningTrains } from '../src/trains.ts';

const train: ScheduledTrain = { id: '20270309:1', line: '1', track: [[1000, 0, -75.7, 45.4], [1100, 1000, -75.7, 45.41]] };
const ask = (read: Parameters<typeof handleTrains>[1]) => handleTrains(new Request('http://localhost/api/trains'), read);

test('a train is drawn along its track, and not before it leaves or after its track ends', () => {
  const [drawn] = runningTrains([train], 1050);
  assert.equal(drawn?.line, '1');
  assert.ok(Math.abs(drawn.position[1] - 45.405) < 1e-9);
  assert.deepEqual([runningTrains([train], 999), runningTrains([train], 1100)], [[], []]);
});

test('a train is still drawn on a device whose clock is wrong', () => {
  for (const wrong of [-600, 600]) assert.equal(runningTrains(onDeviceClock([train], 1050, 1050 + wrong), 1050 + wrong).length, 1);
});

test('answers with the trains, and tells no timetable from no trains', async () => {
  const running = await ask(async () => [train]);
  const { now, ...answer } = await running.json();
  assert.ok(Math.abs(now - Date.now() / 1000) < 5);
  assert.deepEqual([running.status, answer], [200, { ok: true, trains: [train] }]);
  const night = await ask(async () => []);
  assert.deepEqual([night.status, (await night.json()).trains], [200, []]);
  const missing = await ask(async () => null);
  assert.equal(missing.status, 503);
  assert.equal((await missing.json()).error.code, 'NO_DATABASE');
});

test('a timetable that cannot be read is a 500 without its details', async (t) => {
  t.mock.method(console, 'error', () => {});
  const response = await ask(async () => {
    throw new Error('C:/secret/gtfs.sqlite');
  });
  assert.equal(response.status, 500);
  assert.doesNotMatch(await response.text(), /secret/);
});
