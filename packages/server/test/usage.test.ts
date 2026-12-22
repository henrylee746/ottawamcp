import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { createServerFactory } from '../src/server.ts';
import { createLiveFeed } from '../src/live/live-feed.ts';
import { NO_SERVICE_ALERTS } from '../src/live/service-alerts.ts';
import { readFeedStatus } from '../src/status.ts';
import { createUsageMeter, meterTools, usageSchema } from '../src/usage.ts';
import { buildFixtureDb, fixtureTraffic } from './helpers.ts';

const START = Temporal.Instant.from('2027-03-09T12:00:00Z');

describe('createUsageMeter', () => {
  test('starts empty and says when counting began', () => {
    assert.deepEqual(createUsageMeter(START).snapshot(), { since: '2027-03-09T12:00:00Z', tools: {} });
  });

  test('counts each call by tool name, sorted by name', async () => {
    const meter = createUsageMeter(START);
    await meter.measure('find_stop', () => 'a');
    await meter.measure('find_route', async () => 'b');
    await meter.measure('find_stop', () => 'c');
    assert.deepEqual(meter.snapshot().tools, { find_route: { calls: 1, errors: 0 }, find_stop: { calls: 2, errors: 0 } });
    assert.deepEqual(Object.keys(meter.snapshot().tools), ['find_route', 'find_stop']);
  });

  test('a throwing handler counts an error and still throws the same error', async () => {
    const meter = createUsageMeter(START);
    const boom = new Error('boom');
    await assert.rejects(
      meter.measure('find_stop', () => {
        throw boom;
      }),
      (error) => error === boom,
    );
    await assert.rejects(meter.measure('find_stop', async () => Promise.reject(boom)), (error) => error === boom);
    assert.deepEqual(meter.snapshot().tools, { find_stop: { calls: 2, errors: 2 } });
  });

  test('an isError result counts as an error and is returned as it was', async () => {
    const meter = createUsageMeter(START);
    const result = { isError: true, content: [] };
    assert.equal(await meter.measure('find_stop', () => result), result);
    assert.deepEqual(meter.snapshot().tools, { find_stop: { calls: 1, errors: 1 } });
  });

  test('the snapshot is a copy that later calls do not change', async () => {
    const meter = createUsageMeter(START);
    await meter.measure('find_stop', () => 1);
    const before = meter.snapshot();
    await meter.measure('find_stop', () => 2);
    assert.equal(before.tools['find_stop']?.calls, 1);
  });
});

describe('meterTools', () => {
  test('counts calls to tools registered afterwards and passes results and errors through', async () => {
    const meter = createUsageMeter(START);
    const server = new McpServer({ name: 'test', version: '0.0.0' });
    meterTools(server, meter);
    const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] });
    server.registerTool('ok_tool', { inputSchema: z.object({}) }, () => text('fine'));
    server.registerTool('bad_tool', { inputSchema: z.object({}) }, () => {
      throw new Error('broken');
    });
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(serverEnd), client.connect(clientEnd)]);
    assert.deepEqual((await client.callTool({ name: 'ok_tool', arguments: {} })).content, [{ type: 'text', text: 'fine' }]);
    await client.callTool({ name: 'ok_tool', arguments: {} });
    assert.equal((await client.callTool({ name: 'bad_tool', arguments: {} })).isError, true);
    await client.close();
    assert.deepEqual(meter.snapshot().tools, { bad_tool: { calls: 1, errors: 1 }, ok_tool: { calls: 2, errors: 0 } });
  });
});

describe('usage in the status', () => {
  test('calls through the real server, app tool included, show up in readFeedStatus', async () => {
    const dbPath = await buildFixtureDb();
    const traffic = fixtureTraffic().traffic;
    const usage = createUsageMeter(START);
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([createServerFactory({ dbPath, traffic, usage })().connect(serverEnd), client.connect(clientEnd)]);
    await client.callTool({ name: 'find_stop', arguments: { query: 'rideau bank' } });
    await client.callTool({ name: 'find_stop', arguments: { query: 'rideau bank' } });
    // next_departures is registered with registerAppTool and a stop outside the feed's range is a tool error.
    await client.callTool({ name: 'next_departures', arguments: { stop_code: '3009', at: '2020-01-01T08:00' } });
    await client.close();

    const status = await readFeedStatus({ dbPath, live: createLiveFeed(undefined), alerts: NO_SERVICE_ALERTS, traffic, now: START, usage });
    assert.doesNotThrow(() => usageSchema.parse(status.usage));
    assert.deepEqual(status.usage, {
      since: '2027-03-09T12:00:00Z',
      tools: { find_stop: { calls: 2, errors: 0 }, next_departures: { calls: 1, errors: 1 } },
    });
  });
});

describe('createServerFactory with usage', () => {
  test('an unmetered server leaves its calls out of the counts', async () => {
    const usage = createUsageMeter(START);
    const createServer = createServerFactory({ dbPath: 'no-such-file.sqlite', traffic: fixtureTraffic().traffic, usage });
    for (const metered of [false, true]) {
      const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
      const client = new Client({ name: 'test', version: '0.0.0' });
      await Promise.all([(metered ? createServer() : createServer.unmetered()).connect(serverEnd), client.connect(clientEnd)]);
      await client.callTool({ name: 'find_stop', arguments: { query: '3000' } });
      await client.close();
      assert.deepEqual(usage.snapshot().tools, metered ? { find_stop: { calls: 1, errors: 1 } } : {});
    }
  });
});
