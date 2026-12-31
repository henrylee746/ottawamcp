import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { type ReliabilityGridResult } from '@ottawamcp/server';
import type { ToolAnswer } from '../src/tools/caller.ts';
import { handleReliability } from '../src/tools/reliability.ts';
import { handleReliabilityGrid } from '../src/tools/reliability-grid.ts';
import { createTtlCache, RELIABILITY_CACHE_TTL_MS } from '../src/tools/ttl-cache.ts';

const sampleAnswer = (route: string, agency: 'oc-transpo' | 'sto' = 'oc-transpo'): ToolAnswer<'reliability'> => ({
  status: 'insufficient_data',
  agency,
  route,
  stop_code: null,
  stop_name: null,
  day_type: null,
  hour: null,
  n: 0,
  trips: 0,
  days_covered: 0,
  min_observations: 20,
  min_trips: 10,
  min_days: 3,
  recording: { since: null, days: 0 },
  reason: 'none',
  on_time_share: null,
  early_share: null,
  late_share: null,
  median_delay_seconds: null,
  p90_delay_seconds: null,
  cancelled_share: null,
  sto_credit: null,
});

describe('reliability endpoint caching', () => {
  test('passes the language on and caches each one on its own', async () => {
    const cache = createTtlCache<ToolAnswer<'reliability'>>();
    const asked: (string | undefined)[] = [];
    const ask = (query: string) =>
      handleReliability(
        new Request(`http://localhost/api/reliability${query}`),
        async (input) => {
          asked.push(input.language);
          return { ok: true as const, answer: sampleAnswer(input.route), ms: 1 };
        },
        { cache },
      );
    for (const query of ['?route=7', '?route=7&language=fr', '?route=7&language=fr', '?route=7&language=en']) assert.equal((await ask(query)).status, 200);
    assert.deepEqual(asked, ['en', 'fr']);
  });

  test('caches /api/reliability within the 5-minute window, recomputes after, and separates keys by parameter', async () => {
    const cache = createTtlCache<ToolAnswer<'reliability'>>();
    let clock = 1_000_000;
    let calls = 0;
    const logs: string[] = [];
    const call = async (input: { route: string; agency?: 'oc-transpo' | 'sto' | undefined }) => {
      calls += 1;
      return { ok: true as const, answer: sampleAnswer(input.route, input.agency), ms: 1 };
    };
    const ask = (query: string) =>
      handleReliability(new Request(`http://localhost/api/reliability${query}`), call, {
        cache,
        now: () => clock,
        log: (msg) => logs.push(msg),
        slowMs: 0,
      });

    const first = await ask('?route=7&stop_code=3009&hour=8&day_type=weekday');
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('cache-control'), 'public, max-age=300');
    assert.equal(calls, 1);
    assert.equal(logs.length, 1);

    clock += RELIABILITY_CACHE_TTL_MS - 1;
    const second = await ask('?route=7&stop_code=3009&hour=8&day_type=weekday');
    assert.equal(second.status, 200);
    assert.equal(second.headers.get('cache-control'), 'public, max-age=300');
    assert.equal(calls, 1);

    // Different parameter must miss the cache.
    const otherHour = await ask('?route=7&stop_code=3009&hour=9&day_type=weekday');
    assert.equal(otherHour.status, 200);
    assert.equal(calls, 2);

    // Different agency for the same route must miss the cache.
    const oc15 = await ask('?agency=oc-transpo&route=15');
    const sto15 = await ask('?agency=sto&route=15');
    assert.equal(oc15.status, 200);
    assert.equal(sto15.status, 200);
    assert.equal(calls, 4);

    // Advance past the 5-minute window for the original key.
    clock += 1;
    const third = await ask('?route=7&stop_code=3009&hour=8&day_type=weekday');
    assert.equal(third.status, 200);
    assert.equal(calls, 5);
  });

  test('does not cache errors and sends no-store on error responses', async () => {
    const cache = createTtlCache<ToolAnswer<'reliability'>>();
    let calls = 0;
    const call = async () => {
      calls += 1;
      return { ok: false as const, error: { code: 'UNKNOWN_ROUTE' as const, message: 'No route 999' }, ms: 1 };
    };
    const ask = () =>
      handleReliability(new Request('http://localhost/api/reliability?route=999'), call, { cache, slowMs: 100 });

    const first = await ask();
    assert.equal(first.status, 400);
    assert.equal(first.headers.get('cache-control'), 'no-store');
    const second = await ask();
    assert.equal(second.status, 400);
    assert.equal(second.headers.get('cache-control'), 'no-store');
    assert.equal(calls, 2);

    const invalid = await handleReliability(new Request('http://localhost/api/reliability'), call, { cache });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.headers.get('cache-control'), 'no-store');
  });

  test('caches /api/reliability/grid within the window and recomputes after expiry', async () => {
    const cache = createTtlCache<ReliabilityGridResult>();
    let clock = 2_000_000;
    let calls = 0;
    const grid = async (input: { agency?: 'oc-transpo' | 'sto' | undefined; route: string }) => {
      calls += 1;
      return { agency: input.agency ?? 'oc-transpo', route: input.route } as ReliabilityGridResult;
    };
    const ask = (query: string) =>
      handleReliabilityGrid(new Request(`http://localhost/api/reliability/grid${query}`), grid, {
        cache,
        now: () => clock,
        slowMs: 100,
      });

    const first = await ask('?route=7&stop_code=3009');
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('cache-control'), 'public, max-age=300');
    assert.equal(calls, 1);

    clock += 60_000;
    assert.equal((await ask('?route=7&stop_code=3009')).status, 200);
    assert.equal(calls, 1);

    assert.equal((await ask('?agency=oc-transpo&route=15')).status, 200);
    assert.equal((await ask('?agency=sto&route=15')).status, 200);
    assert.equal(calls, 3);

    clock += RELIABILITY_CACHE_TTL_MS;
    assert.equal((await ask('?route=7&stop_code=3009')).status, 200);
    assert.equal(calls, 4);
  });

  test('bounds cache size by evicting the least recently used entry', () => {
    const cache = createTtlCache<number>(2, 60_000);
    cache.set('a', 1, 0);
    cache.set('b', 2, 10);
    // Touch 'a' so 'b' becomes least recently used.
    assert.equal(cache.get('a', 20), 1);
    cache.set('c', 3, 30);
    assert.equal(cache.size(), 2);
    assert.equal(cache.get('a', 40), 1);
    assert.equal(cache.get('b', 40), undefined);
    assert.equal(cache.get('c', 40), 3);
  });

  test('skips caching unreadable history responses while still caching healthy insufficient_data', async () => {
    const reliabilityCache = createTtlCache<ToolAnswer<'reliability'>>();
    let reliabilityCalls = 0;
    const askReliability = (reason: string) =>
      handleReliability(
        new Request('http://localhost/api/reliability?route=7'),
        async () => {
          reliabilityCalls += 1;
          return { ok: true as const, answer: { ...sampleAnswer('7'), reason }, ms: 1 };
        },
        { cache: reliabilityCache, slowMs: 100 },
      );

    const unreadable1 = await askReliability('The recorded history could not be read.');
    assert.equal(unreadable1.headers.get('cache-control'), 'no-store');
    const unreadable2 = await askReliability('The recorded history could not be read.');
    assert.equal(unreadable2.headers.get('cache-control'), 'no-store');
    assert.equal(reliabilityCalls, 2);

    const healthy1 = await askReliability('Not enough history yet.');
    assert.equal(healthy1.headers.get('cache-control'), 'public, max-age=300');
    const healthy2 = await askReliability('Not enough history yet.');
    assert.equal(healthy2.headers.get('cache-control'), 'public, max-age=300');
    assert.equal(reliabilityCalls, 3);

    const gridCache = createTtlCache<ReliabilityGridResult>();
    let gridCalls = 0;
    const askGrid = () =>
      handleReliabilityGrid(
        new Request('http://localhost/api/reliability/grid?route=7'),
        async () => {
          gridCalls += 1;
          return { route: '7', problem: 'The recorded history could not be read.' } as ReliabilityGridResult;
        },
        { cache: gridCache, slowMs: 100 },
      );

    const badGrid1 = await askGrid();
    assert.equal(badGrid1.headers.get('cache-control'), 'no-store');
    const badGrid2 = await askGrid();
    assert.equal(badGrid2.headers.get('cache-control'), 'no-store');
    assert.equal(gridCalls, 2);
  });

  test('rejects whitespace hour and maps NO_DATABASE to 503 and INTERNAL to 500 on /api/reliability', async () => {
    const cache = createTtlCache<ToolAnswer<'reliability'>>();
    const whitespace = await handleReliability(
      new Request('http://localhost/api/reliability?route=7&hour=%20'),
      async () => ({ ok: true as const, answer: sampleAnswer('7'), ms: 1 }),
      { cache },
    );
    assert.equal(whitespace.status, 400);
    assert.equal(whitespace.headers.get('cache-control'), 'no-store');

    const noDb = await handleReliability(
      new Request('http://localhost/api/reliability?route=7'),
      async () => ({ ok: false as const, error: { code: 'NO_DATABASE' as const, message: 'missing' }, ms: 1 }),
      { cache },
    );
    assert.equal(noDb.status, 503);

    const internal = await handleReliability(
      new Request('http://localhost/api/reliability?route=7'),
      async () => ({ ok: false as const, error: { code: 'INTERNAL' as const, message: 'boom' }, ms: 1 }),
      { cache },
    );
    assert.equal(internal.status, 500);
  });
});
