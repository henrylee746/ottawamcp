import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseMcpReply, runSmoke } from './smoke.mjs';
import { planRevert } from './revert-plan.mjs';

const status = (overrides = {}) => ({
  timetable: { status: 'current' },
  liveTrips: { status: 'ok' },
  liveBuses: { status: 'ok' },
  alerts: { status: 'ok' },
  ...overrides,
});
const mcpMessage = (stops) => ({ result: { content: [], structuredContent: { stops } } });
const sse = (message) => `event: message\ndata: ${JSON.stringify(message)}\n\n`;

// A fake site. `routes` maps a path to a function returning a Response.
const site = (routes) => async (url) => {
  const path = new URL(url).pathname;
  return routes[path]();
};
const goodRoutes = {
  '/api/status': () => Response.json(status()),
  '/mcp': () =>
    new Response(sse(mcpMessage([{ stop_code: '3009', name: 'RIDEAU' }])), {
      headers: { 'content-type': 'text/event-stream' },
    }),
};
const run = (routes, options = {}) =>
  runSmoke({ fetchImpl: site(routes), attempts: 1, sleep: async () => {}, ...options });

test('a healthy site passes with no warnings', async () => {
  assert.deepEqual(await run(goodRoutes), { ok: true, failures: [], warnings: [] });
});

test('a JSON reply to /mcp passes too', async () => {
  const routes = { ...goodRoutes, '/mcp': () => Response.json(mcpMessage([{ name: 'RIDEAU / FRIEL' }])) };
  assert.equal((await run(routes)).ok, true);
});

test('an agency feed that is down is a warning, not a failure', async () => {
  const routes = { ...goodRoutes, '/api/status': () => Response.json(status({ liveTrips: { status: 'stale' } })) };
  const result = await run(routes);
  assert.equal(result.ok, true);
  assert.deepEqual(result.warnings, ['liveTrips is stale']);
});

test('a 500 from /api/status fails', async () => {
  const result = await run({ ...goodRoutes, '/api/status': () => new Response('boom', { status: 500 }) });
  assert.equal(result.ok, false);
  assert.match(result.failures[0], /answered 500/);
});

test('a status body without a timetable fails', async () => {
  const result = await run({ ...goodRoutes, '/api/status': () => Response.json({}) });
  assert.match(result.failures[0], /no timetable status/);
});

test('a tool call that returns no stops fails', async () => {
  const empty = () => new Response(sse(mcpMessage([])), { headers: { 'content-type': 'text/event-stream' } });
  assert.match((await run({ ...goodRoutes, '/mcp': empty })).failures[0], /no stops/);
});

test('a stop that is not Rideau fails', async () => {
  const other = () => Response.json(mcpMessage([{ name: 'BANK' }]));
  assert.match((await run({ ...goodRoutes, '/mcp': other })).failures[0], /no stop named Rideau/);
});

test('a JSON-RPC error and a tool error fail', async () => {
  const rpc = () => Response.json({ error: { message: 'no such tool' } });
  assert.match((await run({ ...goodRoutes, '/mcp': rpc })).failures[0], /JSON-RPC error: no such tool/);
  const tool = () => Response.json({ result: { isError: true } });
  assert.match((await run({ ...goodRoutes, '/mcp': tool })).failures[0], /tool error/);
});

test('a network error fails instead of throwing', async () => {
  const result = await runSmoke({
    fetchImpl: async () => {
      throw new Error('connection refused');
    },
    attempts: 1,
  });
  assert.equal(result.ok, false);
  assert.equal(result.failures.length, 2);
});

test('it retries while the new machine settles, and passes if a later attempt does', async () => {
  let calls = 0;
  const routes = {
    ...goodRoutes,
    '/api/status': () => (++calls < 3 ? new Response('starting', { status: 503 }) : Response.json(status())),
  };
  const sleeps = [];
  const result = await run(routes, { attempts: 4, delaySeconds: 20, sleep: async (ms) => sleeps.push(ms) });
  assert.equal(result.ok, true);
  assert.deepEqual(sleeps, [20_000, 20_000]);
});

test('it gives up after the last attempt', async () => {
  const result = await run({ ...goodRoutes, '/api/status': () => new Response('', { status: 503 }) }, { attempts: 3 });
  assert.equal(result.ok, false);
});

test('--force-fail fails a healthy site', async () => {
  const result = await run(goodRoutes, { forceFail: true });
  assert.equal(result.ok, false);
  assert.deepEqual(result.failures, ['forced failure (--force-fail)']);
});

test('parseMcpReply takes the last data line of an event stream', () => {
  assert.deepEqual(parseMcpReply('text/event-stream', 'event: message\ndata: {"a":1}\n\ndata: {"a":2}\n'), { a: 2 });
  assert.throws(() => parseMcpReply('text/event-stream', 'event: ping\n'), /no data line/);
});

const sha = 'a'.repeat(40);
test('the tip of main is reverted', () => {
  assert.equal(planRevert({ sha, tip: sha, subject: 'feat(web): a thing (#90)' }).action, 'revert');
});

test('a release commit is never reverted without a person', () => {
  assert.equal(planRevert({ sha, tip: sha, subject: 'chore(main): release server 0.5.0 (#91)' }).action, 'issue');
  const byFile = planRevert({ sha, tip: sha, subject: 'chore: bump', files: ['packages/eval/CHANGELOG.md'] });
  assert.equal(byFile.action, 'issue');
  assert.equal(planRevert({ sha, tip: sha, subject: 'x', files: ['.release-please-manifest.json'] }).action, 'issue');
});

test('a revert is not reverted again', () => {
  assert.equal(planRevert({ sha, tip: sha, subject: 'revert: feat(web): a thing (#92)' }).action, 'issue');
  assert.equal(planRevert({ sha, tip: sha, subject: 'Revert "feat: a thing"' }).action, 'issue');
});

test('a commit main has moved past is not reverted', () => {
  const result = planRevert({ sha, tip: 'b'.repeat(40), subject: 'fix(server): a thing (#93)' });
  assert.equal(result.action, 'issue');
  assert.match(result.reason, /moved/);
});
