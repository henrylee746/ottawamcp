import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { handleDailyReliability } from '../src/tools/daily-export.ts';
import { DAILY_EXPORT_REQUESTS_PER_MINUTE } from '../src/tools/rate-limit.ts';

const CSV = 'agency,route,hour,day_type,observations,trips,on_time_share,late_share,median_delay_seconds,p90_delay_seconds\noc-transpo,95,8,weekday,10,10,0.5,0.4,299,900\n';
// 08:00 in Ottawa on 2027-03-09.
const NOW = Temporal.Instant.from('2027-03-09T13:00:00Z');

describe('the daily export route', () => {
  const ask = (query: string, csvOf: (date: number) => string | null = () => CSV, headers: HeadersInit = {}) =>
    handleDailyReliability(new Request(`http://localhost/api/reliability/daily${query}`, { headers }), csvOf, NOW);
  const errorCode = async (response: Response) => ((await response.json()) as { error: { code: string } }).error.code;

  test('answers with the CSV of the date asked for, as a download', async () => {
    let asked: number | null = null;
    const response = ask('?date=2027-03-01', (date) => ((asked = date), CSV));
    assert.equal(response.status, 200);
    assert.equal(asked, 20270301);
    assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8');
    assert.equal(response.headers.get('content-disposition'), 'attachment; filename="reliability-2027-03-01.csv"');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(await response.text(), CSV);
  });

  test('is yesterday in Ottawa without a date', async () => {
    let asked: number | null = null;
    // 02:00 UTC on 2027-03-10 is still 2027-03-09 in Ottawa.
    const response = handleDailyReliability(new Request('http://localhost/api/reliability/daily'), (date) => ((asked = date), CSV), Temporal.Instant.from('2027-03-10T02:00:00Z'));
    assert.equal(response.status, 200);
    assert.equal(asked, 20270308);
  });

  test('turns down a date that is not YYYY-MM-DD or not on the calendar', async () => {
    for (const query of ['?date=yesterday', '?date=2026-02-30', '?date=2027-3-9', '?date=']) {
      const response = ask(query, () => assert.fail('no date is read'));
      assert.equal(response.status, 400, query);
      assert.equal(await errorCode(response), 'INVALID_INPUT');
    }
  });

  test('is 404 for a date with nothing recorded, and 500 when the history cannot be read', async (t) => {
    const empty = ask('?date=2027-03-01', () => null);
    assert.equal(empty.status, 404);
    assert.equal(await errorCode(empty), 'NOT_FOUND');

    t.mock.method(console, 'error', () => undefined);
    const broken = ask('?date=2027-03-01', () => assert.fail('database disk image is malformed'));
    assert.equal(broken.status, 500);
    assert.equal(broken.headers.get('cache-control'), 'no-store');
    assert.equal(await errorCode(broken), 'INTERNAL');
  });

  test('asks a visitor who sends too many requests to wait', async () => {
    process.env['OTTAWA_CLIENT_IP_HEADER'] = 'x-test-ip';
    try {
      const headers = { 'x-test-ip': 'daily-export-visitor' };
      for (let i = 0; i < DAILY_EXPORT_REQUESTS_PER_MINUTE; i++) assert.equal(ask('?date=2027-03-01', undefined, headers).status, 200);
      const limited = ask('?date=2027-03-01', undefined, headers);
      assert.equal(limited.status, 429);
      assert.equal(limited.headers.get('cache-control'), 'no-store');
      assert.ok(Number(limited.headers.get('retry-after')) > 0);
      assert.equal(await errorCode(limited), 'RATE_LIMITED');
    } finally {
      delete process.env['OTTAWA_CLIENT_IP_HEADER'];
    }
  });
});
