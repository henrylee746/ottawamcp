import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ottawaNow } from '../src/ottawa-time.ts';
import { type ParkAndCycleLot, type ParkAndCycleReply, seasonStatus } from '../src/park-and-cycle.ts';
import { handleParkAndCycle, parseParkAndCycle } from '../src/tools/park-and-cycle.ts';
import { createTtlCache } from '../src/tools/ttl-cache.ts';

const row = (properties: Record<string, unknown> = {}, coordinates: unknown = [-75.66, 45.45]) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties: { OBJECTID: 786, NUMBER_: '5', NAME_EN: 'Parkway ', NAME_FR: 'Promenade', CAPACITY: 40, SEASON: 'ALL', FEE: 'NO', ...properties },
});
const feed = (...features: unknown[]) => ({ type: 'FeatureCollection', features });
const only = (properties: Record<string, unknown>): ParkAndCycleLot => {
  const [lot] = parseParkAndCycle(feed(row(properties)));
  assert.ok(lot);
  return lot;
};

describe('NCC Park and Cycle rows', () => {
  test('reads a lot, trims its names and adds the lot number', () => {
    assert.deepEqual(parseParkAndCycle(feed(row())), [
      { id: 786, name: { en: 'Parkway (P5)', fr: 'Promenade (P5)' }, latitude: 45.45, longitude: -75.66, capacity: 40, season: 'year-round', paid: false },
    ]);
  });

  test('leaves the name alone when there is no lot number', () => {
    assert.equal(only({ NUMBER_: ' ' }).name.en, 'Parkway');
    assert.equal(only({ NUMBER_: null }).name.fr, 'Promenade');
  });

  test('uses the other language when one name is blank', () => {
    assert.deepEqual(only({ NAME_FR: ' ', NUMBER_: null }).name, { en: 'Parkway', fr: 'Parkway' });
  });

  test('says when a lot is in Gatineau Park, unless its name already does', () => {
    assert.deepEqual(only({ PORTFOLIO: 'GATINEAU PARK', NUMBER_: '', NAME_EN: 'Visitor Centre', NAME_FR: 'Centre des visiteurs' }).name, { en: 'Visitor Centre (Gatineau Park)', fr: 'Centre des visiteurs (parc de la Gatineau)' });
    assert.equal(only({ PORTFOLIO: 'GATINEAU PARK', NAME_EN: 'Gatineau Park Gate' }).name.en, 'Gatineau Park Gate (P5)');
  });

  test('treats a capacity of 0 or none as unknown', () => {
    assert.equal(only({ CAPACITY: 0 }).capacity, null);
    assert.equal(only({ CAPACITY: null }).capacity, null);
  });

  test('reads the fee, and does not guess when it is blank', () => {
    assert.equal(only({ FEE: 'YES' }).paid, true);
    assert.equal(only({ FEE: 'NO' }).paid, false);
    assert.equal(only({ FEE: ' ' }).paid, null);
  });

  test('reads the season, and does not guess at other codes', () => {
    assert.equal(only({ SEASON: 'SUM' }).season, 'summer');
    assert.equal(only({ SEASON: 'WIN' }).season, 'unknown');
    assert.equal(only({ SEASON: null }).season, 'unknown');
  });

  test('skips bad rows and keeps the rest', () => {
    const lots = parseParkAndCycle(feed(row({ OBJECTID: 'x' }), { type: 'Feature', geometry: null }, row({}, [500, 45]), row({ NAME_EN: '', NAME_FR: null }), row({ OBJECTID: 9 })));
    assert.deepEqual(lots.map(({ id }) => id), [9]);
  });

  test('rejects an error body', () => {
    assert.throws(() => parseParkAndCycle({ error: { code: 400, message: 'Invalid query' } }));
  });
});

test('summer lots are closed from November 15 through April 30, Ottawa time', () => {
  const at = (instant: string) => seasonStatus('summer', ottawaNow(Date.parse(instant)));
  assert.equal(at('2026-11-14T23:59:00-05:00'), 'summer-open');
  assert.equal(at('2026-11-15T00:00:00-05:00'), 'summer-closed');
  assert.equal(at('2027-01-01T12:00:00-05:00'), 'summer-closed');
  assert.equal(at('2027-04-30T23:59:00-04:00'), 'summer-closed');
  assert.equal(at('2027-05-01T00:00:00-04:00'), 'summer-open');
});

test('the date does not change lots that are not summer lots', () => {
  for (const day of ['2027-01-15', '2027-07-15']) {
    assert.equal(seasonStatus('year-round', day), 'year-round');
    assert.equal(seasonStatus('unknown', day), 'unknown');
  }
});

test('the endpoint keeps good answers for an hour and never keeps failures', async () => {
  const cache = createTtlCache<readonly ParkAndCycleLot[]>(1, 60 * 60_000);
  let clock = 0;
  let fetches = 0;
  let body: unknown = { error: { code: 500 } };
  const ask = async () => {
    const response = await handleParkAndCycle(
      new Request('http://localhost/api/park-and-cycle'),
      async () => {
        fetches += 1;
        return body;
      },
      { cache, now: () => clock },
    );
    return { status: response.status, reply: (await response.json()) as ParkAndCycleReply };
  };

  const failed = await ask();
  assert.equal(failed.status, 502);
  assert.equal(!failed.reply.ok && failed.reply.error.code, 'UPSTREAM_UNAVAILABLE');

  body = feed(row());
  const loaded = await ask();
  assert.equal(loaded.status, 200);
  assert.equal(loaded.reply.ok && loaded.reply.lots.length, 1);
  clock = 60 * 60_000 - 1;
  await ask();
  assert.equal(fetches, 2);
  clock += 1;
  await ask();
  assert.equal(fetches, 3);
});
