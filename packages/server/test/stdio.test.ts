import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { buildFixtureDb } from './helpers.ts';

const client = new Client({ name: 'stdio-test', version: '0.0.0' });

before(async () => {
  const env = Object.fromEntries(
    Object.entries({ ...process.env, OTTAWA_GTFS_DB: await buildFixtureDb(), OTTAWA_GTFS_AUTO_REFRESH: '0', OC_TRANSPO_API_KEY: '' }).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  const bin = join(import.meta.dirname, '..', 'src', 'bin.ts');
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin], env, stderr: 'ignore' }));
});

after(() => client.close());

test('the stdio server lists its tools and answers find_stop', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['commute_advice', 'find_place', 'find_route', 'find_stop', 'live_buses', 'next_departures', 'park_and_ride', 'road_events']);

  const result = await client.callTool({ name: 'find_stop', arguments: { query: 'rideau bank' } });
  assert.notEqual(result.isError, true);
  assert.deepEqual(result.structuredContent, {
    stops: [{ stop_code: '1234', name: 'BANK / RIDEAU', latitude: 45.42, longitude: -75.695, routes: [], wheelchair_boarding: 'no' }],
  });
});

test('a tool error comes back as an isError result naming the error', async () => {
  const result = await client.callTool({ name: 'next_departures', arguments: { stop_code: '3009', at: '2020-01-01T08:00' } });
  assert.equal(result.isError, true);
  assert.match(JSON.stringify(result.content), /OUT_OF_FEED_RANGE/);
});
