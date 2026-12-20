import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GET as getStatus } from '../app/api/status/route.ts';
import { POST as postTools } from '../app/api/tools/route.ts';
import { POST as postMcp } from '../app/mcp/route.ts';
import {
  createRateLimiter,
  DAILY_EXPORT_REQUESTS_PER_MINUTE,
  REQUESTS_PER_MINUTE,
  take,
  waitSeconds,
  waitSecondsForDailyExport,
} from '../src/tools/rate-limit.ts';

test('a visitor gets a full burst, then waits, then gets requests back over the minute', () => {
  let bucket = undefined;
  for (let i = 0; i < REQUESTS_PER_MINUTE; i++) {
    const result = take(bucket, 0);
    assert.equal(result.waitSeconds, 0);
    bucket = result.bucket;
  }
  assert.equal(take(bucket, 0).waitSeconds, 1);
  assert.equal(take(bucket, 500).waitSeconds, 0);
  assert.equal(take(bucket, 60_000).bucket.tokens, REQUESTS_PER_MINUTE - 1);
});

test('visitors are limited separately, and only when the header is configured', () => {
  const ask = (ip: string) => waitSeconds(new Request('http://x/', { headers: { 'x-test-ip': ip } }), 0);
  delete process.env['OTTAWA_CLIENT_IP_HEADER'];
  for (let i = 0; i <= REQUESTS_PER_MINUTE; i++) assert.equal(ask('a'), 0);
  process.env['OTTAWA_CLIENT_IP_HEADER'] = 'x-test-ip';
  for (let i = 0; i < REQUESTS_PER_MINUTE; i++) assert.equal(ask('a'), 0);
  assert.ok(ask('a') > 0);
  assert.equal(ask('b'), 0);
  delete process.env['OTTAWA_CLIENT_IP_HEADER'];
});

test('evicts oldest visitors when over the cap within one minute so buckets stay bounded', () => {
  process.env['OTTAWA_CLIENT_IP_HEADER'] = 'x-test-ip';
  try {
    const req = (id: string) => new Request('http://x/', { headers: { 'x-test-ip': id } });
    // Exhaust the first visitor's burst so we can verify it gets evicted after 10,000 more distinct visitors arrive.
    for (let i = 0; i < REQUESTS_PER_MINUTE; i++) assert.equal(waitSeconds(req('first'), 1000), 0);
    assert.ok(waitSeconds(req('first'), 1000) > 0);
    for (let i = 0; i < 10_005; i++) assert.equal(waitSeconds(req(`v-${i}`), 1000), 0);
    // Because 'first' was evicted under pressure, it starts with a fresh burst instead of remaining locked out.
    assert.equal(waitSeconds(req('first'), 1000), 0);
  } finally {
    delete process.env['OTTAWA_CLIENT_IP_HEADER'];
  }
});

test('limiters with the same scope share globalThis buckets, and daily export uses a tighter separate bucket', () => {
  process.env['OTTAWA_CLIENT_IP_HEADER'] = 'x-test-ip';
  try {
    const scopeA1 = createRateLimiter('test-shared-scope', 2);
    const scopeA2 = createRateLimiter('test-shared-scope', 2);
    const req = (ip: string) => new Request('http://x/', { headers: { 'x-test-ip': ip } });
    assert.equal(scopeA1(req('shared-ip'), 1000), 0);
    assert.equal(scopeA2(req('shared-ip'), 1000), 0);
    assert.ok(scopeA1(req('shared-ip'), 1000) > 0);

    for (let i = 0; i < DAILY_EXPORT_REQUESTS_PER_MINUTE; i++) {
      assert.equal(waitSecondsForDailyExport(req('daily-only-ip'), 1000), 0);
    }
    assert.ok(waitSecondsForDailyExport(req('daily-only-ip'), 1000) > 0);
    assert.equal(waitSeconds(req('daily-only-ip'), 1000), 0);
  } finally {
    delete process.env['OTTAWA_CLIENT_IP_HEADER'];
  }
});

test('429 responses from /api/tools, /api/status, and /mcp send cache-control: no-store and retry-after', async () => {
  process.env['OTTAWA_CLIENT_IP_HEADER'] = 'x-test-ip';
  try {
    const ip = 'route-429-no-store';
    const req = (url: string, init: RequestInit = {}) =>
      new Request(url, { ...init, headers: { ...init.headers, 'x-test-ip': ip } });
    for (let i = 0; i < REQUESTS_PER_MINUTE; i++) {
      assert.equal(waitSeconds(req('http://x/'), Date.now()), 0);
    }
    const toolsRes = await postTools(req('http://x/api/tools', { method: 'POST', body: '{}' }));
    const statusRes = await getStatus(req('http://x/api/status'));
    const mcpRes = await postMcp(req('http://x/mcp', { method: 'POST', body: '{}' }));
    for (const res of [toolsRes, statusRes, mcpRes]) {
      assert.equal(res.status, 429);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      assert.ok(Number(res.headers.get('retry-after')) > 0);
    }
  } finally {
    delete process.env['OTTAWA_CLIENT_IP_HEADER'];
  }
});
