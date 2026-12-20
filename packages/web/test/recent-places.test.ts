import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Picked } from '../src/place-search.ts';
import { MAX_RECENT, RECENT_KEY, readRecent, remember, writeRecent } from '../src/recent-places.ts';

const stop = (code: string): Picked => ({ kind: 'stop', stop: { stop_code: code, name: `STOP ${code}`, latitude: 45.4, longitude: -75.7 } });
const place = (latitude: number, name = 'Somewhere'): Picked => ({ kind: 'place', place: { name, address: null, latitude, longitude: -75.7 } });

function memory(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [[RECENT_KEY, initial]]);
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

test('the newest choice comes first and picking one again moves it up instead of repeating it', () => {
  const list = remember(remember(remember([], stop('3009')), place(45.42, 'City Hall')), stop('3009'));
  assert.deepEqual(list.map((item) => (item.kind === 'stop' ? item.stop.stop_code : item.place.name)), ['3009', 'City Hall']);
});

test('only the latest few are kept', () => {
  let list: Picked[] = [];
  for (let i = 0; i < MAX_RECENT + 3; i++) list = remember(list, stop(String(1000 + i)));
  assert.equal(list.length, MAX_RECENT);
  assert.equal(list[0]?.kind === 'stop' ? list[0].stop.stop_code : '', String(1000 + MAX_RECENT + 2));
});

test('a stop keeps its name and position but not the routes that the search found with it', () => {
  const found = { kind: 'stop', stop: { stop_code: '3009', name: 'RIDEAU', latitude: 45.4, longitude: -75.7, routes: [{ route: '1', mode: 'o-train' }], wheelchair_boarding: 'yes' } } as const;
  assert.deepEqual(remember([], found)[0], { kind: 'stop', stop: { stop_code: '3009', name: 'RIDEAU', latitude: 45.4, longitude: -75.7 } });
});

test('the list survives storage, and a place keeps both of its names', () => {
  const store = memory();
  const both: Picked = { kind: 'place', place: { name: 'Parliament Hill', address: '111 Wellington', latitude: 45.4237, longitude: -75.7009, name_en: 'Parliament Hill', name_fr: 'Colline du Parlement' } };
  writeRecent(store, remember([], both));
  assert.deepEqual(readRecent(store), [both]);
  writeRecent(store, []);
  assert.equal(store.data.has(RECENT_KEY), false);
});

test('stored text that is damaged or from elsewhere gives no entries, and good entries beside bad ones stay', () => {
  assert.deepEqual(readRecent(memory('not json')), []);
  assert.deepEqual(readRecent(memory('{"kind":"stop"}')), []);
  assert.deepEqual(readRecent(null), []);
  const good = stop('3011');
  const mixed = JSON.stringify([{ kind: 'stop', stop: { stop_code: 3011, name: 'x', latitude: 1, longitude: 2 } }, { kind: 'place', place: { name: 'x', address: 5, latitude: 1, longitude: 2 } }, null, good]);
  assert.deepEqual(readRecent(memory(mixed)), [good]);
});

test('storage that refuses to write does not break choosing a place', () => {
  const full = { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} };
  assert.doesNotThrow(() => writeRecent(full, [stop('3009')]));
});
