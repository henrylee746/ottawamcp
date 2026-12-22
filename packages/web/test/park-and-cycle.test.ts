import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ParkAndCycleLot } from '@ottawamcp/server/park-and-cycle';
import { handleParkAndCycle } from '../src/tools/park-and-cycle.ts';

const LOT: ParkAndCycleLot = { id: 786, name: { en: 'Parkway (P5)', fr: 'Promenade (P5)' }, latitude: 45.45, longitude: -75.66, capacity: 40, season: 'year-round', paid: false };

test('the map endpoint gives the lots, or says the NCC data could not be read without the details', async (t) => {
  t.mock.method(console, 'error', () => {});
  const ask = (readLots: () => Promise<ParkAndCycleLot[]>) => handleParkAndCycle(new Request('http://localhost/api/park-and-cycle'), readLots);

  const loaded = await ask(async () => [LOT]);
  assert.equal(loaded.status, 200);
  assert.deepEqual(await loaded.json(), { ok: true, lots: [LOT] });

  const failed = await ask(async () => {
    throw new Error('secret');
  });
  assert.equal(failed.status, 502);
  assert.equal(failed.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await failed.json(), { ok: false, error: { code: 'UPSTREAM_UNAVAILABLE', message: 'The NCC parking data could not be read.' } });
});
