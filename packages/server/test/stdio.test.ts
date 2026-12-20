import assert from 'node:assert/strict';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import packageJson from '../package.json' with { type: 'json' };
import { buildFixtureDb } from './helpers.ts';

const client = new Client({ name: 'stdio-test', version: '0.0.0' });

before(async () => {
  const env = Object.fromEntries(
    Object.entries({ ...process.env, OTTAWA_GTFS_DB: await buildFixtureDb(), OTTAWA_GTFS_AUTO_REFRESH: '0', OC_TRANSPO_API_KEY: '', OTTAWA_RELIABILITY_URL: '0' }).filter(
      (entry): entry is [string, string] => entry[1] !== undefined,
    ),
  );
  const bin = join(import.meta.dirname, '..', 'src', 'bin.ts');
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [bin], env, stderr: 'ignore' }));
});

after(() => client.close());

test('the server tells clients the version of its package', () => {
  assert.equal(client.getServerVersion()?.version, packageJson.version);
});

test('the stdio server lists its tools and answers find_stop', async () => {
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((tool) => tool.name).sort(), ['commute_advice', 'find_place', 'find_route', 'find_stop', 'live_buses', 'next_departures', 'park_and_ride', 'reliability', 'road_events', 'route_schedule', 'service_status', 'stop_schedule']);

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

test('next_departures links to an HTML page that loads nothing from the network', async () => {
  const { tools } = await client.listTools();
  const ui = tools.find((tool) => tool.name === 'next_departures')?._meta?.['ui'] as { resourceUri: string };
  const { contents } = await client.readResource({ uri: ui.resourceUri });
  assert.equal(contents.length, 1);
  const page = contents[0]!;
  assert.equal(page.uri, ui.resourceUri);
  assert.equal(page.mimeType, 'text/html;profile=mcp-app');
  assert.ok('text' in page);
  assert.match(page.text, /^<!doctype html>/i);
  assert.doesNotMatch(page.text, /https?:\/\//);
  assert.doesNotMatch(page.text, /<link|@import|url\(|\ssrc=/i);
});
