import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { type ReliabilityCellResult, type ReliabilityGridResult, reliabilityGrid } from '@ottawamcp/server';
import { RELIABILITY_COPY } from '../src/reliability-copy.ts';
import {
  DAY_TYPES,
  defaultCellKey,
  filterStopsForRoute,
  formatDelay,
  formatHour,
  formatHourRange,
  formatPercent,
  onTimeTier,
  recordingBannerState,
  selectInitialRoute,
} from '../src/reliability-view.ts';
import { handleReliabilityGrid } from '../src/tools/reliability-grid.ts';
import { REQUESTS_PER_MINUTE } from '../src/tools/rate-limit.ts';
import { createTtlCache } from '../src/tools/ttl-cache.ts';

const counts = { n: 40, trips: 12, days_covered: 4, cancelled_share: null };
const ok = (day_type: ReliabilityCellResult['day_type'], hour: number, on_time_share: number): ReliabilityCellResult => ({
  status: 'ok',
  day_type,
  hour,
  ...counts,
  on_time_share,
  early_share: 0,
  late_share: 1 - on_time_share,
  median_delay_seconds: 60,
  p90_delay_seconds: 300,
});
const thin = (day_type: ReliabilityCellResult['day_type'], hour: number): ReliabilityCellResult => ({
  status: 'insufficient_data',
  day_type,
  hour,
  n: 3,
  trips: 1,
  days_covered: 1,
  cancelled_share: null,
});
const gridOf = (filled: ReliabilityCellResult[]) => ({
  cells: DAY_TYPES.flatMap((day) =>
    Array.from({ length: 24 }, (_, hour) => filled.find((cell) => cell.day_type === day && cell.hour === hour) ?? thin(day, hour)),
  ),
});

describe('the recording banner', () => {
  test('says the history is unreadable before anything else', () => {
    assert.deepEqual(recordingBannerState({ since: '2026-12-01T05:00:00Z', days: 18 }, 'broken'), { kind: 'error', problem: 'broken' });
  });

  test('has no figures to show until the first observation', () => {
    assert.deepEqual(recordingBannerState({ since: null, days: 0 }, null), { kind: 'empty' });
  });

  test('says when recording began once it has', () => {
    assert.deepEqual(recordingBannerState({ since: '2026-12-01T05:00:00Z', days: 18 }, null), { kind: 'active', since: '2026-12-01T05:00:00Z', days: 18 });
  });
});

describe('a cell', () => {
  test('falls in a band of its on-time share', () => {
    assert.equal(onTimeTier(ok('weekday', 8, 0.85)), 'high');
    assert.equal(onTimeTier(ok('weekday', 8, 0.84)), 'mid');
    assert.equal(onTimeTier(ok('weekday', 8, 0.7)), 'mid');
    assert.equal(onTimeTier(ok('weekday', 8, 0.69)), 'low');
    assert.equal(onTimeTier(ok('weekday', 8, 0.5)), 'low');
    assert.equal(onTimeTier(ok('weekday', 8, 0.49)), 'poor');
  });

  test('without enough data has no band', () => {
    assert.equal(onTimeTier(thin('sunday', 3)), 'none');
  });
});

describe('formatting', () => {
  test('writes a delay in minutes, early or late', () => {
    assert.equal(formatDelay(120, 'en'), '2 min late');
    assert.equal(formatDelay(120, 'fr'), '2 min de retard');
    assert.equal(formatDelay(-30, 'en'), '0.5 min early');
    assert.equal(formatDelay(-30, 'fr'), "0,5 min d'avance");
    assert.equal(formatDelay(2, 'en'), '0 min');
  });

  test('writes hours and shares the way each language does', () => {
    assert.equal(formatHour(8, 'en'), '08:00');
    assert.equal(formatHour(8, 'fr'), '8 h');
    assert.equal(formatHourRange(8, 'en'), '08:00 to 08:59');
    assert.equal(formatHourRange(17, 'fr'), '17 h à 17 h 59');
    assert.equal(formatPercent(0.824, 'en'), '82%');
    assert.equal(formatPercent(0.824, 'fr'), '82\u00a0%');
  });
});

describe('the first cell shown', () => {
  test('is weekdays at 8 when it has figures', () => {
    assert.equal(defaultCellKey(gridOf([ok('weekday', 7, 0.9), ok('weekday', 8, 0.9)])), 'weekday:8');
  });

  test('is the first cell with figures when weekdays at 8 has none', () => {
    assert.equal(defaultCellKey(gridOf([ok('saturday', 14, 0.9), ok('sunday', 2, 0.9)])), 'saturday:14');
  });

  test('is weekdays at 8 when no cell has figures', () => {
    assert.equal(defaultCellKey(gridOf([])), 'weekday:8');
  });
});

test('a stop search on a route keeps the stops that route serves as a bus', () => {
  const stops = [
    { stop_code: '3009', name: 'Rideau', routes: [{ route: '7', mode: 'bus' }, { route: '1', mode: 'o-train' }] },
    { stop_code: '3010', name: 'Hurdman', routes: [{ route: '1', mode: 'o-train' }] },
    { stop_code: '1234', name: 'Bank', routes: [{ route: '6', mode: 'bus' }] },
  ];
  assert.deepEqual(filterStopsForRoute(stops, '7').map((stop) => stop.stop_code), ['3009']);
  assert.deepEqual(filterStopsForRoute(stops, '1'), []);
});

describe('initial route selection', () => {
  const routes = [
    { agency: 'oc-transpo' as const, route: '7', name: 'St-Laurent' },
    { agency: 'oc-transpo' as const, route: '15', name: 'Blair' },
    { agency: 'sto' as const, route: '15', name: 'DES ERABLES' },
    { agency: 'sto' as const, route: '400', name: 'Rapibus' },
  ];

  test('picks explicit agency, STO-only route without agency, OC Transpo on collision, and route 7 by default', () => {
    assert.deepEqual(selectInitialRoute(routes, 'sto', '15'), { agency: 'sto', route: '15' });
    assert.deepEqual(selectInitialRoute(routes, 'sto', undefined), { agency: 'sto', route: '15' });
    assert.deepEqual(selectInitialRoute(routes, undefined, '400'), { agency: 'sto', route: '400' });
    assert.deepEqual(selectInitialRoute(routes, undefined, '15'), { agency: 'oc-transpo', route: '15' });
    assert.deepEqual(selectInitialRoute(routes, undefined, undefined), { agency: 'oc-transpo', route: '7' });
    assert.equal(selectInitialRoute([], 'sto', '15'), null);
  });
});

describe('the page copy', () => {
  test('has the same strings in English and French', () => {
    assert.deepEqual(Object.keys(RELIABILITY_COPY.fr).sort(), Object.keys(RELIABILITY_COPY.en).sort());
  });

  test('has no long dashes or curly quotes', () => {
    const texts = (value: unknown): string[] => {
      if (typeof value === 'string') return [value];
      if (typeof value === 'function') {
        return [
          ...texts(value('oc-transpo', '7', 'St-Laurent', '3009')),
          ...texts(value('sto', '15', 'DES ERABLES', null)),
          ...texts(value('7', '3009', 'Rideau')),
        ];
      }
      if (value && typeof value === 'object') return Object.values(value).flatMap(texts);
      return [];
    };
    for (const text of texts(RELIABILITY_COPY)) assert.doesNotMatch(text, /[—–‘’“”]/, text);
  });
});

describe('the grid route', () => {
  const grid = { route: '7' } as ReliabilityGridResult;
  const ask = (
    query: string,
    answer: (input: object) => Promise<ReliabilityGridResult> = async () => grid,
    headers: HeadersInit = {},
    options: Parameters<typeof handleReliabilityGrid>[2] = {},
  ) =>
    handleReliabilityGrid(new Request(`http://localhost/api/reliability/grid${query}`, { headers }), answer, {
      ...options,
      cache: options.cache ?? createTtlCache(),
    });

  test('answers with the grid for the agency, route and stop asked for', async () => {
    let asked: object | null = null;
    const response = await ask('?agency=sto&route=15', async (input) => ((asked = input), grid), {}, {});
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=300');
    assert.deepEqual(await response.json(), grid);
    assert.deepEqual(asked, { agency: 'sto', route: '15' });
  });

  test('turns down a missing route, an invalid agency, or a stop code that is not 4 digits', async () => {
    for (const query of ['', '?agency=bad&route=15', '?route=7&stop_code=12']) {
      const response = await ask(query);
      assert.equal(response.status, 400);
      assert.equal(((await response.json()) as { error: { code: string } }).error.code, 'INVALID_INPUT');
    }
  });

  test('passes on the code of a tool error, and 503 when there is no timetable', async () => {
    const unknown = Object.assign(new Error('Route 7 is not scheduled at stop 3009.'), { name: 'ToolError', code: 'UNKNOWN_ROUTE' });
    const notServed = await ask('?route=7&stop_code=3009', async () => Promise.reject(unknown));
    assert.equal(notServed.status, 400);
    assert.deepEqual(await notServed.json(), { error: { code: 'UNKNOWN_ROUTE', message: 'Route 7 is not scheduled at stop 3009.' } });

    const missing = await ask('?route=7', async (input) => reliabilityGrid({ schedule: null, history: undefined, now: Temporal.Now.instant() }, input as { route: string }));
    assert.equal(missing.status, 503);
    assert.equal(missing.headers.get('cache-control'), 'no-store');
    assert.equal(((await missing.json()) as { error: { code: string } }).error.code, 'NO_DATABASE');
  });

  test('asks a visitor who sends too many requests to wait', async () => {
    process.env['OTTAWA_CLIENT_IP_HEADER'] = 'x-test-ip';
    try {
      const headers = { 'x-test-ip': 'grid-visitor' };
      for (let i = 0; i < REQUESTS_PER_MINUTE; i++) assert.equal((await ask('?route=7', undefined, headers)).status, 200);
      const limited = await ask('?route=7', undefined, headers);
      assert.equal(limited.status, 429);
      assert.ok(Number(limited.headers.get('retry-after')) > 0);
      assert.equal(((await limited.json()) as { error: { code: string } }).error.code, 'RATE_LIMITED');
    } finally {
      delete process.env['OTTAWA_CLIENT_IP_HEADER'];
    }
  });
});
