import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REQUESTS_PER_MINUTE, take, waitSeconds } from '../src/tools/rate-limit.ts';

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
