import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { before, describe, test } from 'node:test';
import { createServerFactory, createTrafficFeeds, type PlaceSearch } from '@ottawamcp/server';
import { importGtfs } from '../../server/dist/schedule/import.js';
import { directorySource } from '../../server/dist/schedule/sources.js';
import { connectTools, type ToolCaller } from '../src/tools/caller.ts';
import { handleToolRequest } from '../src/tools/handle.ts';

const LOT = { id: 7, name: 'Fallowfield', latitude: 45.29, longitude: -75.73, capacity: 1709 };

/** The real tools, without a timetable, with a City service that only has Park & Ride lots and a stand-in place search. */
let tools: ToolCaller;
before(async () => {
  const traffic = createTrafficFeeds(async (url) => {
    if (url.endsWith('/park_and_ride')) return { park_and_rides: [LOT] };
    throw new Error('ECONNREFUSED');
  });
  const places: PlaceSearch = {
    search: async () => [{ name: 'Ottawa City Hall', nameEn: null, nameFr: null, address: '110 Laurier Avenue West', latitude: 45.4208, longitude: -75.69027 }],
  };
  tools = await connectTools(createServerFactory({ dbPath: join(mkdtempSync(join(tmpdir(), 'ottawamcp-web-')), 'missing.sqlite'), traffic, places }));
});

async function post(body: string) {
  const response = await handleToolRequest(new Request('http://localhost/api/tools', { method: 'POST', body }), tools);
  const reply: {
    ok: boolean;
    answer?: { lots?: { name: string }[]; places?: { name: string; address: string | null }[] };
    error?: { code: string; message: string };
  } = await response.json();
  return { status: response.status, reply };
}
const call = (tool: string, input: object) => post(JSON.stringify({ tool, arguments: input }));

describe('the tool route', () => {
  test('answers with the structured result of the tool', async () => {
    const { status, reply } = await call('park_and_ride', { language: 'fr' });
    assert.equal(status, 200);
    assert.deepEqual(reply.answer?.lots?.map((lot) => lot.name), ['Fallowfield']);

    const placed = await call('find_place', { query: '110 Laurier Ave W', language: 'en' });
    assert.equal(placed.status, 200);
    assert.deepEqual(placed.reply.answer?.places, [
      { name: 'Ottawa City Hall', address: '110 Laurier Avenue West', latitude: 45.4208, longitude: -75.69027 },
    ]);
  });

  test('refuses tools that are not on the list, bad arguments and bodies that are not JSON', async () => {
    for (const { status, reply } of [await call('delete_everything', {}), await call('find_stop', { query: 7 }), await post('not json')]) {
      assert.equal(status, 400);
      assert.equal(reply.error?.code, 'INVALID_INPUT');
    }
  });

  test('passes tool errors through with their code', async () => {
    const missing = await call('find_stop', { query: 'rideau' });
    assert.equal(missing.status, 200);
    assert.equal(missing.reply.error?.code, 'NO_DATABASE');
    assert.equal((await call('road_events', {})).reply.error?.code, 'UPSTREAM_UNAVAILABLE');
  });
});

test('answers a brief commute_advice call, which leaves out fields of the full answer', async () => {
  const dbPath = join(mkdtempSync(join(tmpdir(), 'ottawamcp-web-')), 'gtfs.sqlite');
  await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(import.meta.dirname, '../../server/test/fixtures/gtfs')) }], dbPath);
  const planner = await connectTools(createServerFactory({ dbPath, traffic: createTrafficFeeds(() => Promise.reject(new Error('ECONNREFUSED'))) }));
  const body = { tool: 'commute_advice', arguments: { from: { stop_code: '3009' }, to: { stop_code: '1234' }, depart_at: '2027-03-09T07:30', brief: true } };
  const response = await handleToolRequest(new Request('http://localhost/api/tools', { method: 'POST', body: JSON.stringify(body) }), planner);
  const reply: { ok: boolean; answer?: { options: object[]; paths: string[][] } } = await response.json();
  assert.ok(reply.ok, JSON.stringify(reply));
  const [option] = reply.answer!.options;
  assert.ok(option && !('park_and_ride' in option));
  assert.equal(reply.answer!.paths.length, reply.answer!.options.length);
});

test('an unexpected failure is reported without its details', async (t) => {
  t.mock.method(console, 'error', () => {});
  const broken = await connectTools(
    createServerFactory({
      dbPath: 'unused',
      traffic: { roadEvents: () => Promise.reject(new Error('secret at /srv/app.ts:10')), parkAndRides: () => Promise.reject(new Error('secret')), parkAndCycle: () => Promise.reject(new Error('secret')) },
    }),
  );
  const reply = await broken({ tool: 'road_events', arguments: { language: 'en', limit: 10, radius_m: 2000 } });
  assert.ok(!reply.ok);
  assert.equal(reply.error.code, 'INTERNAL');
  assert.ok(!JSON.stringify(reply).includes('secret'));
});
