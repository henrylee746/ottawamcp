import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { PlaceSearch } from '../src/places/place-index.ts';
import { createServerFactory } from '../src/server.ts';
import { findPlaceText } from '../src/tools/find-place.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';

async function callFindPlace(options: { places?: PlaceSearch; streetsPath?: string }) {
  const server = createServerFactory({
    dbPath: join(mkdtempSync(join(tmpdir(), 'ottawamcp-no-db-')), 'missing.sqlite'),
    traffic: createTrafficFeeds(async () => ({})),
    ...options,
  })();
  const client = new Client({ name: 'place-test', version: '0.0.0' });
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  await server.connect(serverEnd);
  await client.connect(clientEnd);
  const reply = await client.callTool({ name: 'find_place', arguments: { query: 'Carleton University' } });
  await client.close();
  return reply;
}

describe('find_place', () => {
  test('answers even when no GTFS database exists', async () => {
    const carleton = { name: 'Carleton University', nameEn: null, nameFr: null, address: '1125 Colonel By Drive', latitude: 45.38586, longitude: -75.695 };
    const reply = await callFindPlace({ places: { search: async () => [carleton] } });
    assert.notEqual(reply.isError, true);
    assert.deepEqual(reply.structuredContent, {
      places: [{ name: 'Carleton University', address: '1125 Colonel By Drive', latitude: 45.38586, longitude: -75.695 }],
    });
  });

  test('says how to build the street file when there is none', async () => {
    const reply = await callFindPlace({ streetsPath: join(mkdtempSync(join(tmpdir(), 'ottawamcp-no-streets-')), 'streets.sqlite') });
    assert.equal(reply.isError, true);
    assert.match((reply.content as { text: string }[])[0]!.text, /^NO_PLACE_INDEX: .*bun run build:streets/);
  });

  test('is annotated as closed world because it searches a local index', async () => {
    const server = createServerFactory({
      dbPath: join(mkdtempSync(join(tmpdir(), 'ottawamcp-no-db-')), 'missing.sqlite'),
      traffic: createTrafficFeeds(async () => ({})),
      places: { search: async () => [] },
    })();
    const client = new Client({ name: 'annotation-test', version: '0.0.0' });
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    await server.connect(serverEnd);
    await client.connect(clientEnd);
    const { tools } = await client.listTools();
    await client.close();
    assert.equal(tools.find((tool) => tool.name === 'find_place')?.annotations?.openWorldHint, false);
  });

  test('reads as one place per line, or says nothing matched', () => {
    assert.equal(
      findPlaceText({ places: [{ name: 'Carleton University', address: '1125 Colonel By Drive', latitude: 45.38586, longitude: -75.695 }] }),
      'Carleton University, 1125 Colonel By Drive (45.38586, -75.695)',
    );
    assert.equal(findPlaceText({ places: [] }), 'No places matched.');
  });
});
