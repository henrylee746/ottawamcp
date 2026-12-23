import assert from 'node:assert/strict';
import { copyFileSync, mkdtempSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { parseToolErrorText } from '../src/errors.ts';
import { openSchedule, type Schedule } from '../src/schedule/schedule.ts';
import { createScheduleStore } from '../src/schedule/store.ts';
import { createServerFactory } from '../src/server.ts';
import { createTrafficFeeds } from '../src/traffic/feeds.ts';
import { RENAME_OVER_OPEN_FILE } from './open-file-rename.ts';
import { tinyCity } from './tiny-city.ts';

function wrapSchedule(schedule: Schedule) {
  let closed = false;
  const wrapped: Schedule = {
    get timezone() {
      return schedule.timezone;
    },
    get feedStart() {
      return schedule.feedStart;
    },
    get feedEnd() {
      return schedule.feedEnd;
    },
    get stops() {
      return schedule.stops;
    },
    get routes() {
      return schedule.routes;
    },
    stop: (code) => schedule.stop(code),
    departures: (query) => schedule.departures(query),
    routeTrips: (query) => schedule.routeTrips(query),
    calls: (trip) => schedule.calls(trip),
    tripTimes: (gtfsId) => schedule.tripTimes(gtfsId),
    tripEnds: (gtfsId) => schedule.tripEnds(gtfsId),
    tripShape: (gtfsId) => schedule.tripShape(gtfsId),
    patternMap: (pattern) => schedule.patternMap(pattern),
    scheduledTrips: (query) => schedule.scheduledTrips(query),
    scheduledTripsByHour: (query) => schedule.scheduledTripsByHour(query),
    dayType: (serviceDate) => schedule.dayType(serviceDate),
    platforms: (code) => schedule.platforms(code),
    tripDirection: (gtfsId) => schedule.tripDirection(gtfsId),
    routeDirections: (agency, route) => schedule.routeDirections(agency, route),
    headsign: (gtfsId) => schedule.headsign(gtfsId),
    stopName: (gtfsId, agency) => schedule.stopName(gtfsId, agency),
    importedOn: () => schedule.importedOn(),
    timetable: () => schedule.timetable(),
    close() {
      closed = true;
      schedule.close();
    },
  };
  return { wrapped, isClosed: () => closed };
}

function replaceDb(sourcePath: string, dbPath: string): void {
  const tempPath = `${dbPath}.next`;
  copyFileSync(sourcePath, tempPath);
  renameSync(tempPath, dbPath);
}

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('createScheduleStore', () => {
  test('loads a database that appears after starting with none', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-store-'));
    const dbPath = join(dir, 'gtfs.sqlite');
    const store = createScheduleStore(dbPath);

    assert.equal(await store.withSchedule((s) => s), null);

    const city = await tinyCity({ stops: { ALPHA: [0, 0], BETA: [1000, 0] }, trips: [{ route: '10', calls: ['ALPHA 08:00', 'BETA 08:10'] }] });
    copyFileSync(city.dbPath, dbPath);

    const names = await store.withSchedule((s) => s?.stops.map((stop) => stop.name) ?? []);
    assert.deepEqual(names, ['ALPHA', 'BETA']);
    store.close();
    city.schedule.close();
  });

  test('swaps in a replaced database and closes the previous handle', { skip: RENAME_OVER_OPEN_FILE }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-store-'));
    const dbPath = join(dir, 'gtfs.sqlite');
    const v1 = await tinyCity({ stops: { FIRST: [0, 0], END: [1000, 0] }, trips: [{ route: '1', calls: ['FIRST 08:00', 'END 08:10'] }] });
    const v2 = await tinyCity({ stops: { SECOND: [0, 0], END: [1000, 0] }, trips: [{ route: '2', calls: ['SECOND 09:00', 'END 09:10'] }] });
    copyFileSync(v1.dbPath, dbPath);

    const tracked: ReturnType<typeof wrapSchedule>[] = [];
    const store = createScheduleStore(dbPath, (path) => {
      const opened = openSchedule(path);
      if (!opened) return null;
      const w = wrapSchedule(opened);
      tracked.push(w);
      return w.wrapped;
    });

    assert.deepEqual(await store.withSchedule((s) => s?.stops.map((stop) => stop.name)), ['FIRST', 'END']);
    assert.equal(tracked[0]?.isClosed(), false);

    replaceDb(v2.dbPath, dbPath);

    assert.deepEqual(await store.withSchedule((s) => s?.stops.map((stop) => stop.name)), ['SECOND', 'END']);
    assert.equal(tracked[0]?.isClosed(), true);
    assert.equal(tracked[1]?.isClosed(), false);

    store.close();
    assert.equal(tracked[1]?.isClosed(), true);
    v1.schedule.close();
    v2.schedule.close();
  });

  test('drains in-flight callers before closing the replaced schedule', { skip: RENAME_OVER_OPEN_FILE }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-store-'));
    const dbPath = join(dir, 'gtfs.sqlite');
    const v1 = await tinyCity({ stops: { ONE: [0, 0], END: [1000, 0] }, trips: [{ route: '1', calls: ['ONE 08:00', 'END 08:10'] }] });
    const v2 = await tinyCity({ stops: { TWO: [0, 0], END: [1000, 0] }, trips: [{ route: '2', calls: ['TWO 09:00', 'END 09:10'] }] });
    copyFileSync(v1.dbPath, dbPath);

    const tracked: ReturnType<typeof wrapSchedule>[] = [];
    const store = createScheduleStore(dbPath, (path) => {
      const opened = openSchedule(path);
      if (!opened) return null;
      const w = wrapSchedule(opened);
      tracked.push(w);
      return w.wrapped;
    });

    const entered = deferred();
    const resume = deferred();
    const inFlight = store.withSchedule(async (s) => {
      assert.ok(s);
      entered.resolve();
      await resume.promise;
      return s.stops.map((stop) => stop.name);
    });
    await entered.promise;

    replaceDb(v2.dbPath, dbPath);

    const newer = await store.withSchedule((s) => s?.stops.map((stop) => stop.name));
    assert.deepEqual(newer, ['TWO', 'END']);
    assert.equal(tracked[0]?.isClosed(), false);

    resume.resolve();
    assert.deepEqual(await inFlight, ['ONE', 'END']);
    assert.equal(tracked[0]?.isClosed(), true);

    store.close();
    v1.schedule.close();
    v2.schedule.close();
  });

  test('keeps the previous schedule if a replacement file is corrupt', { skip: RENAME_OVER_OPEN_FILE }, async (t) => {
    const errors: unknown[][] = [];
    t.mock.method(console, 'error', (...args: unknown[]) => errors.push(args));

    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-store-'));
    const dbPath = join(dir, 'gtfs.sqlite');
    const v1 = await tinyCity({ stops: { VALID: [0, 0], END: [1000, 0] }, trips: [{ route: '1', calls: ['VALID 08:00', 'END 08:10'] }] });
    copyFileSync(v1.dbPath, dbPath);

    const store = createScheduleStore(dbPath);
    assert.deepEqual(await store.withSchedule((s) => s?.stops.map((stop) => stop.name)), ['VALID', 'END']);

    const corruptTemp = `${dbPath}.corrupt`;
    writeFileSync(corruptTemp, 'not a sqlite file');
    renameSync(corruptTemp, dbPath);

    assert.deepEqual(await store.withSchedule((s) => s?.stops.map((stop) => stop.name)), ['VALID', 'END']);
    assert.equal(errors.length, 1);

    store.close();
    v1.schedule.close();
  });
});

describe('server hot reload', () => {
  test('find_stop picks up a replaced database without restarting the server', { skip: RENAME_OVER_OPEN_FILE }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-server-reload-'));
    const dbPath = join(dir, 'gtfs.sqlite');
    const v1 = await tinyCity({ stops: { OLDSTOP: [0, 0], END: [1000, 0] }, trips: [{ route: '1', calls: ['OLDSTOP 08:00', 'END 08:10'] }] });
    const v2 = await tinyCity({ stops: { NEWSTOP: [0, 0], END: [1000, 0] }, trips: [{ route: '2', calls: ['NEWSTOP 09:00', 'END 09:10'] }] });
    copyFileSync(v1.dbPath, dbPath);

    const server = createServerFactory({ dbPath, traffic: createTrafficFeeds(async () => ({ events: [] })) })();
    const client = new Client({ name: 'reload-test', version: '0.0.0' });
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    await server.connect(serverEnd);
    await client.connect(clientEnd);

    const first = await client.callTool({ name: 'find_stop', arguments: { query: 'NEWSTOP' } });
    assert.deepEqual(first.structuredContent, { stops: [] });

    replaceDb(v2.dbPath, dbPath);

    const second = await client.callTool({ name: 'find_stop', arguments: { query: 'NEWSTOP' } });
    assert.deepEqual((second.structuredContent as { stops: { name: string }[] }).stops.map((s) => s.name), ['NEWSTOP']);

    await client.close();
    v1.schedule.close();
    v2.schedule.close();
  });

  test('commute_advice drains cleanly when the database is swapped mid-request', { skip: RENAME_OVER_OPEN_FILE }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-server-race-'));
    const dbPath = join(dir, 'gtfs.sqlite');
    const v1 = await tinyCity({
      stops: { ORIGIN: [0, 0], DEST: [2000, 0] },
      trips: [{ route: '11', calls: ['ORIGIN 08:00', 'DEST 08:10'], along: [[0, 0], [2000, 0]] }],
    });
    const v2 = await tinyCity({
      stops: { NEWSTOP: [0, 0], DEST: [2000, 0] },
      trips: [{ route: '22', calls: ['NEWSTOP 09:00', 'DEST 09:10'], along: [[0, 0], [2000, 0]] }],
    });
    copyFileSync(v1.dbPath, dbPath);

    const roadStarted = deferred();
    const releaseRoad = deferred();
    const server = createServerFactory({
      dbPath,
      traffic: createTrafficFeeds(async () => {
        roadStarted.resolve();
        await releaseRoad.promise;
        return { events: [] };
      }),
    })();
    const client = new Client({ name: 'race-test', version: '0.0.0' });
    const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
    await server.connect(serverEnd);
    await client.connect(clientEnd);

    const advicePromise = client.callTool({
      name: 'commute_advice',
      arguments: { from: v1.stop('ORIGIN'), to: v1.stop('DEST'), depart_at: '2027-03-09T07:45' },
    });

    await roadStarted.promise;
    replaceDb(v2.dbPath, dbPath);

    // Concurrent call loads v2 and retires v1 while commute_advice is still suspended on road events.
    const concurrentFind = await client.callTool({ name: 'find_stop', arguments: { query: 'NEWSTOP' } });
    assert.deepEqual((concurrentFind.structuredContent as { stops: { name: string }[] }).stops.map((s) => s.name), ['NEWSTOP']);

    releaseRoad.resolve();
    const advice = await advicePromise;
    assert.notEqual(advice.isError, true);
    const options = (advice.structuredContent as { options: { legs: { kind: string; route?: string }[] }[] }).options;
    assert.equal(options[0]?.legs[0]?.route, '11');

    const after = await client.callTool({ name: 'find_stop', arguments: { query: 'NEWSTOP' } });
    assert.deepEqual((after.structuredContent as { stops: { name: string }[] }).stops.map((s) => s.name), ['NEWSTOP']);

    await client.close();
    v1.schedule.close();
    v2.schedule.close();
  });

  test('parseToolErrorText rejects strings without the code separator', () => {
    assert.equal(parseToolErrorText('NO_DATABASE!'), null);
    assert.deepEqual(parseToolErrorText('NO_DATABASE: missing'), { code: 'NO_DATABASE', message: 'missing' });
  });
});
