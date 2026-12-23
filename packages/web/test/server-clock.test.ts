import assert from 'node:assert/strict';
import { type TestContext, test } from 'node:test';
import { serverNow } from '../src/server-clock.ts';
import { postTool } from '../src/tools/client.ts';

const SERVER_MS = Date.parse('2026-12-21T13:15:00.000Z');

/** Sets the device's clock `wrongBy` ms off the server's, then gets one tool reply sent at `serverMs`. */
async function replyAt(t: TestContext, serverMs: number, wrongBy: number, headers: Record<string, string> = { date: new Date(serverMs).toUTCString() }) {
  t.mock.timers.reset();
  t.mock.timers.enable({ apis: ['Date'], now: serverMs + wrongBy });
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { headers }));
  await postTool('live_buses', {}, new AbortController().signal);
}

test('tells the server time to within a second on a device with a wrong clock', async (t) => {
  for (const wrongBy of [3_600_000, -90_000, 5_000]) {
    await replyAt(t, SERVER_MS + 700, wrongBy);
    assert.ok(Math.abs(serverNow() - (SERVER_MS + 700)) < 1000, `${wrongBy}: ${serverNow() - SERVER_MS}`);
    t.mock.timers.tick(30_000);
    assert.ok(Math.abs(serverNow() - (SERVER_MS + 30_700)) < 1000);
  }
});

test('leaves a correct clock alone, although the header has no fraction of a second', async (t) => {
  await replyAt(t, SERVER_MS + 500, 0);
  for (const fraction of [0, 250, 999]) {
    await replyAt(t, SERVER_MS + fraction, 0);
    assert.equal(serverNow(), SERVER_MS + fraction);
  }
});

test('does not jump between replies once a wrong clock is corrected', async (t) => {
  const corrections = [];
  for (const later of [100, 30_900, 60_000, 90_500]) {
    await replyAt(t, SERVER_MS + later, 3_600_000);
    corrections.push(serverNow() - Date.now());
  }
  assert.equal(new Set(corrections).size, 1);
});

test('keeps the last correction when a reply has no date', async (t) => {
  await replyAt(t, SERVER_MS, 3_600_000);
  const before = serverNow();
  await replyAt(t, SERVER_MS, 3_600_000, {});
  assert.equal(serverNow(), before);
});
