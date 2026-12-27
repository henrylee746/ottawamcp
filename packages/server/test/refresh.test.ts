import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { crc32 } from 'node:zlib';
import { importGtfs } from '../src/schedule/import.ts';
import { lastCheckedAt, readFeedMeta, refreshGtfs, startGtfsRefresh } from '../src/schedule/refresh.ts';
import { openSchedule } from '../src/schedule/schedule.ts';
import { directorySource } from '../src/schedule/sources.ts';
import { FIXTURES } from './helpers.ts';

/** Builds an uncompressed ZIP buffer from a directory so `yauzl` reads a real archive without network I/O. */
function zipDirectory(dir: string): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const name of readdirSync(dir).sort()) {
    const data = readFileSync(join(dir, name));
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = crc32(data) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localParts.push(local, nameBytes, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBytes);

    offset += local.length + nameBytes.length + data.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  const count = readdirSync(dir).length;
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(count, 8);
  eocd.writeUInt16LE(count, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

const OC_URL = 'https://example.test/GTFSExport.zip';
const STO_URL = 'https://example.test/sto/GTFS.zip';
const FEEDS = [
  { agency: 'oc-transpo', url: OC_URL },
  { agency: 'sto', url: STO_URL },
] as const;
const ZIPS = new Map([
  [OC_URL, zipDirectory(join(FIXTURES, 'gtfs'))],
  [STO_URL, zipDirectory(join(FIXTURES, 'sto-gtfs'))],
]);

function zipResponse(url: string | URL | Request, headers: Record<string, string>): Response {
  const zip = ZIPS.get(String(url));
  if (!zip) throw new Error(`unexpected URL ${String(url)}`);
  return new Response(new Uint8Array(zip), { status: 200, headers });
}

function makeTempDbPath(): { dir: string; dbPath: string } {
  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-refresh-'));
  return { dir, dbPath: join(dir, 'gtfs.sqlite') };
}

function readMetaMap(dbPath: string): Map<string, string> {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    return new Map(
      db
        .prepare('SELECT key, value FROM meta')
        .all()
        .map((row) => [String(row['key']), String(row['value'])]),
    );
  } finally {
    db.close();
  }
}

/** The OC Transpo fixture as a new export whose service begins on 10 March 2027, a day after `EVENING_BEFORE`. */
function zipStartingTheNextDay(): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'ottawamcp-next-feed-'));
  cpSync(join(FIXTURES, 'gtfs'), dir, { recursive: true });
  for (const name of ['calendar.txt', 'feed_info.txt']) {
    writeFileSync(join(dir, name), readFileSync(join(dir, name), 'utf8').replaceAll('20270308', '20270310'));
  }
  return zipDirectory(dir);
}

const EVENING_BEFORE = Date.parse('2027-03-09T18:55:00-05:00');

describe('refreshGtfs with a new feed that starts later', () => {
  const nextFeed = zipStartingTheNextDay();
  const fetchNext: typeof fetch = async (url) => (String(url) === OC_URL ? new Response(new Uint8Array(nextFeed)) : zipResponse(url, {}));

  async function currentTimetable(): Promise<string> {
    const { dbPath } = makeTempDbPath();
    await refreshGtfs({ dbPath, feeds: FEEDS, now: () => EVENING_BEFORE - 3600_000, fetchFn: async (url) => zipResponse(url, {}) });
    return dbPath;
  }

  const tripsOn = (dbPath: string, date: string) => {
    const schedule = openSchedule(dbPath)!;
    try {
      return schedule.scheduledTrips({ route: '95', stop: null, serviceDate: Temporal.PlainDate.from(date), hour: null });
    } finally {
      schedule.close();
    }
  };

  test('keeps the service running now until it is over, past midnight, then takes the new feed', async () => {
    const dbPath = await currentTimetable();
    const running = tripsOn(dbPath, '2027-03-09');
    assert.ok(running > 0);
    const at = (time: string) => refreshGtfs({ dbPath, feeds: FEEDS, now: () => Date.parse(time), fetchFn: fetchNext });

    assert.equal((await at('2027-03-09T18:55:00-05:00')).status, 'waiting');
    assert.equal((await at('2027-03-10T03:00:00-05:00')).status, 'waiting');
    assert.equal(tripsOn(dbPath, '2027-03-09'), running);

    assert.equal((await at('2027-03-10T04:00:00-05:00')).status, 'updated');
    assert.equal(tripsOn(dbPath, '2027-03-09'), 0);
  });

  test('takes the new feed at once when the timetable it replaces has no service today either', async () => {
    const dbPath = await currentTimetable();
    const result = await refreshGtfs({ dbPath, feeds: FEEDS, now: () => Date.parse('2027-03-01T12:00:00-05:00'), fetchFn: fetchNext });
    assert.equal(result.status, 'updated');
  });

  test('takes the new feed at once when forced', async () => {
    const dbPath = await currentTimetable();
    const result = await refreshGtfs({ dbPath, feeds: FEEDS, force: true, now: () => EVENING_BEFORE, fetchFn: fetchNext });
    assert.equal(result.status, 'updated');
  });

  test('the server asks again after retryMs while it waits, even when the last check was recent', { timeout: 10_000 }, async (t) => {
    const dbPath = await currentTimetable();
    let clock = EVENING_BEFORE;
    let onEvent = () => {};
    const nextEvent = () => new Promise<void>((resolve) => (onEvent = resolve));
    const events: string[] = [];

    t.mock.timers.enable({ apis: ['setTimeout'] });
    const handle = startGtfsRefresh({
      dbPath,
      feeds: FEEDS,
      intervalMs: 24 * 3600_000,
      retryMs: 40,
      now: () => clock,
      fetchFn: fetchNext,
      onEvent: (event) => {
        events.push(event.kind);
        onEvent();
      },
    });

    const waited = nextEvent();
    t.mock.timers.tick(40);
    await waited;
    clock = Date.parse('2027-03-10T04:00:00-05:00');
    const updated = nextEvent();
    t.mock.timers.tick(40);
    await updated;
    handle.stop();

    assert.deepEqual(events, ['waiting', 'updated']);
  });
});

describe('refreshGtfs', () => {
  test('downloads every feed, imports them into one database, saves feed metadata, and writes the checked marker', async () => {
    const { dbPath } = makeTempDbPath();
    const t0 = Date.UTC(2026, 11, 17, 12, 0, 0);
    const result = await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      now: () => t0,
      fetchFn: async (url) =>
        zipResponse(url, url === OC_URL ? { etag: '0x8DF573CE3800813', 'last-modified': 'Fri, 11 Dec 2026 04:11:53 GMT' } : { etag: '"sto-1"' }),
    });

    assert.equal(result.status, 'updated');
    assert.equal(result.summary.departures, 10); // 8 from OC Transpo, 2 from STO

    const meta = readMetaMap(dbPath);
    assert.equal(meta.get('source_etag:oc-transpo'), '0x8DF573CE3800813');
    assert.equal(meta.get('source_last_modified:oc-transpo'), 'Fri, 11 Dec 2026 04:11:53 GMT');
    assert.equal(meta.get('source_url:oc-transpo'), OC_URL);
    assert.equal(meta.get('source_etag:sto'), '"sto-1"');
    assert.equal(meta.get('source_url:sto'), STO_URL);
    assert.equal(meta.get('source_kind'), 'url');
    assert.equal(meta.get('imported_at'), new Date(t0).toISOString());
    assert.equal(lastCheckedAt(dbPath), t0);
    assert.equal(openSchedule(dbPath)?.stops.length, 4);
  });

  test('sends conditional headers per feed and skips rebuilding when none changed, without touching gtfs.sqlite', async () => {
    const { dbPath } = makeTempDbPath();
    const t0 = Date.UTC(2026, 11, 17, 12, 0, 0);
    await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      now: () => t0,
      fetchFn: async (url) =>
        zipResponse(url, url === OC_URL ? { etag: '0x8DF573CE3800813', 'last-modified': 'Fri, 11 Dec 2026 04:11:53 GMT' } : { etag: '"sto-1"' }),
    });

    const beforeStat = statSync(dbPath);
    const seenHeaders = new Map<string, Headers>();
    const t1 = t0 + 3600_000;
    const second = await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      now: () => t1,
      fetchFn: async (url, init) => {
        seenHeaders.set(String(url), new Headers(init?.headers));
        return new Response(null, { status: 304 });
      },
    });

    assert.equal(second.status, 'not_modified');
    assert.equal(seenHeaders.get(OC_URL)?.get('if-none-match'), '0x8DF573CE3800813');
    assert.equal(seenHeaders.get(OC_URL)?.get('if-modified-since'), 'Fri, 11 Dec 2026 04:11:53 GMT');
    assert.equal(seenHeaders.get(STO_URL)?.get('if-none-match'), '"sto-1"');

    const afterStat = statSync(dbPath);
    assert.equal(afterStat.ino, beforeStat.ino);
    assert.equal(afterStat.mtimeMs, beforeStat.mtimeMs);
    assert.equal(lastCheckedAt(dbPath), t1);
  });

  test('when one feed changed, downloads the unchanged one again and rebuilds with both', async () => {
    const { dbPath } = makeTempDbPath();
    await refreshGtfs({ dbPath, feeds: FEEDS, fetchFn: async (url) => zipResponse(url, { etag: '"v1"' }) });

    const requests: string[] = [];
    const result = await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      fetchFn: async (url, init) => {
        const conditional = new Headers(init?.headers).has('if-none-match');
        requests.push(`${url === OC_URL ? 'oc' : 'sto'}${conditional ? ' if changed' : ''}`);
        if (url === OC_URL && conditional) return new Response(null, { status: 304 });
        return zipResponse(url, { etag: url === OC_URL ? '"v1"' : '"v2"' });
      },
    });

    assert.equal(result.status, 'updated');
    assert.deepEqual(requests, ['oc if changed', 'sto if changed', 'oc']);
    assert.equal(result.summary.departures, 10);
    assert.equal(readFeedMeta(dbPath).validators.get('sto')?.etag, '"v2"');
  });

  test('force omits conditional headers and rebuilds', async () => {
    const { dbPath } = makeTempDbPath();
    await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      fetchFn: async (url) => zipResponse(url, { etag: '"v1"', 'last-modified': 'Fri, 11 Dec 2026 04:11:53 GMT' }),
    });

    const seenHeaders: Headers[] = [];
    const forced = await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      force: true,
      fetchFn: async (url, init) => {
        seenHeaders.push(new Headers(init?.headers));
        return zipResponse(url, { etag: '"v2"' });
      },
    });

    assert.equal(forced.status, 'updated');
    assert.equal(seenHeaders.length, 2);
    for (const headers of seenHeaders) {
      assert.equal(headers.get('if-none-match'), null);
      assert.equal(headers.get('if-modified-since'), null);
    }
    assert.equal(readFeedMeta(dbPath).validators.get('oc-transpo')?.etag, '"v2"');
  });

  test('ignores stored validators on an outdated SCHEMA_VERSION database and rebuilds', async () => {
    const { dbPath } = makeTempDbPath();
    const oldDb = new DatabaseSync(dbPath);
    oldDb.exec('PRAGMA user_version = 3; CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);');
    oldDb.prepare('INSERT INTO meta (key, value) VALUES (?, ?)').run('source_etag', '"old-etag"');
    oldDb.close();

    const seenHeaders: Headers[] = [];
    const res = await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      fetchFn: async (url, init) => {
        seenHeaders.push(new Headers(init?.headers));
        return zipResponse(url, { etag: '"new-etag"' });
      },
    });

    assert.equal(res.status, 'updated');
    assert.equal(seenHeaders[0]?.get('if-none-match'), null);
    assert.equal(openSchedule(dbPath)?.stops.length, 4);
  });

  test('HTTP failure of either feed keeps the previous database, cleans temp files, and preserves lastCheckedAt', async () => {
    const { dir, dbPath } = makeTempDbPath();
    const t0 = Date.UTC(2026, 11, 17, 12, 0, 0);
    await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      now: () => t0,
      fetchFn: async (url) => zipResponse(url, { etag: '"v1"' }),
    });

    const t1 = t0 + 60_000;
    await assert.rejects(
      refreshGtfs({
        dbPath,
        feeds: FEEDS,
        force: true,
        now: () => t1,
        fetchFn: async (url) => (url === STO_URL ? new Response('upstream error', { status: 503 }) : zipResponse(url, { etag: '"v2"' })),
      }),
      /sto\/GTFS\.zip failed: HTTP 503/,
    );

    assert.deepEqual(readdirSync(dir).sort(), ['gtfs.sqlite', 'gtfs.sqlite.checked']);
    assert.equal(lastCheckedAt(dbPath), t0);
    assert.equal(openSchedule(dbPath)?.stops.length, 4);
  });

  test('concurrent in-process refreshes share one download of each feed', async () => {
    const { dbPath } = makeTempDbPath();
    let fetchCount = 0;
    const [a, b] = await Promise.all([
      refreshGtfs({
        dbPath,
        feeds: FEEDS,
        fetchFn: async (url) => {
          fetchCount++;
          return zipResponse(url, { etag: '"shared"' });
        },
      }),
      refreshGtfs({
        dbPath,
        feeds: FEEDS,
        fetchFn: async (url) => {
          fetchCount++;
          return zipResponse(url, { etag: '"shared"' });
        },
      }),
    ]);

    assert.equal(fetchCount, 2);
    assert.equal(a.status, 'updated');
    assert.equal(b.status, 'updated');
  });

  test('respects active cross-process lock and recovers stale locks', async () => {
    const { dbPath } = makeTempDbPath();
    const lockPath = `${dbPath}.lock`;
    const t0 = Date.UTC(2026, 11, 17, 12, 0, 0);

    // Live PID and fresh timestamp -> locked.
    writeFileSync(lockPath, JSON.stringify({ pid: process.pid, at: t0 - 1000 }));
    let fetchCount = 0;
    const locked = await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      now: () => t0,
      lockStaleMs: 60_000,
      fetchFn: async (url) => {
        fetchCount++;
        return zipResponse(url, {});
      },
    });
    assert.equal(locked.status, 'locked');
    assert.equal(fetchCount, 0);

    // Expired timestamp -> recovered and rebuilt.
    writeFileSync(lockPath, JSON.stringify({ pid: process.pid, at: t0 - 120_000 }));
    const fromExpired = await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      now: () => t0,
      lockStaleMs: 60_000,
      fetchFn: async (url) => zipResponse(url, { etag: '"recovered-age"' }),
    });
    assert.equal(fromExpired.status, 'updated');
    assert.equal(existsSync(lockPath), false);

    // Dead PID even with fresh timestamp -> recovered and rebuilt.
    writeFileSync(lockPath, JSON.stringify({ pid: 999_999_999, at: t0 }));
    const fromDeadPid = await refreshGtfs({
      dbPath,
      feeds: FEEDS,
      now: () => t0,
      force: true,
      lockStaleMs: 60_000,
      fetchFn: async (url) => zipResponse(url, { etag: '"recovered-pid"' }),
    });
    assert.equal(fromDeadPid.status, 'updated');
    assert.equal(readFeedMeta(dbPath).validators.get('oc-transpo')?.etag, '"recovered-pid"');
    assert.equal(existsSync(lockPath), false);
  });
});

describe('startGtfsRefresh', () => {
  test('skips missing databases and manual --zip imports', async (t) => {
    const { dbPath: missingDb } = makeTempDbPath();
    const { dbPath: zipDb } = makeTempDbPath();
    await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) }], zipDb, {
      imported_at: new Date(0).toISOString(),
      source_kind: 'zip',
    });

    t.mock.timers.enable({ apis: ['setTimeout'] });
    let fetches = 0;
    const h1 = startGtfsRefresh({
      dbPath: missingDb,
      intervalMs: 25,
      fetchFn: async (url) => {
        fetches++;
        return zipResponse(url, {});
      },
    });
    const h2 = startGtfsRefresh({
      dbPath: zipDb,
      intervalMs: 25,
      fetchFn: async (url) => {
        fetches++;
        return zipResponse(url, {});
      },
    });

    for (let check = 0; check < 3; check++) {
      t.mock.timers.tick(25);
      await new Promise(setImmediate);
    }
    h1.stop();
    h2.stop();
    assert.equal(fetches, 0);
  });

  test('runs immediately when stale and backs off to retryMs after an error', { timeout: 10_000 }, async (t) => {
    const { dbPath } = makeTempDbPath();
    const t0 = Date.UTC(2026, 11, 17, 12, 0, 0);
    await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) }], dbPath, {
      imported_at: new Date(t0 - 120_000).toISOString(),
      source_kind: 'url',
    });

    const events: string[] = [];
    let attempts = 0;
    let onEvent = () => {};
    const nextEvent = () =>
      new Promise<void>((resolve) => {
        onEvent = resolve;
      });

    t.mock.timers.enable({ apis: ['setTimeout'] });
    const failed = nextEvent();
    const handle = startGtfsRefresh({
      dbPath,
      feeds: [FEEDS[0]],
      intervalMs: 60_000,
      retryMs: 40,
      now: () => t0,
      fetchFn: async () => {
        attempts++;
        if (attempts === 1) throw new Error('offline');
        return new Response(null, { status: 304 });
      },
      onEvent: (event) => {
        events.push(event.kind);
        onEvent();
      },
    });

    t.mock.timers.tick(1);
    await failed;
    const retried = nextEvent();
    t.mock.timers.tick(39);
    assert.equal(attempts, 1);
    t.mock.timers.tick(1);
    assert.equal(attempts, 2);
    await retried;
    handle.stop();

    assert.deepEqual(events, ['error', 'not_modified']);
  });

  test('stop cancels the check that is already scheduled', { timeout: 10_000 }, async (t) => {
    const { dbPath } = makeTempDbPath();
    const t0 = Date.UTC(2026, 11, 17, 12, 0, 0);
    await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) }], dbPath, {
      imported_at: new Date(t0 - 10_000).toISOString(),
      source_kind: 'url',
    });

    let fetches = 0;
    let firstEvent!: () => void;
    const first = new Promise<void>((resolve) => {
      firstEvent = resolve;
    });
    const intervalMs = 50;
    t.mock.timers.enable({ apis: ['setTimeout'] });
    const handle = startGtfsRefresh({
      dbPath,
      feeds: [FEEDS[0]],
      intervalMs,
      now: () => t0,
      fetchFn: async () => {
        fetches++;
        return new Response(null, { status: 304 });
      },
      onEvent: () => firstEvent(),
    });

    t.mock.timers.tick(1);
    await first;
    handle.stop();
    const fetchesAtStop = fetches;
    t.mock.timers.tick(intervalMs * 4);
    await new Promise(setImmediate);

    assert.equal(fetches, fetchesAtStop);
  });

  test('does not send stored validators when a feed source_url changes', async () => {
    const { dbPath } = makeTempDbPath();
    await refreshGtfs({
      dbPath,
      feeds: [FEEDS[0]],
      fetchFn: async (url) => zipResponse(url, { etag: '"v1"', 'last-modified': 'Fri, 11 Dec 2026 04:11:53 GMT' }),
    });

    const movedUrl = 'https://example.test/moved/GTFS.zip';
    const seenHeaders: Headers[] = [];
    const res = await refreshGtfs({
      dbPath,
      feeds: [{ agency: 'oc-transpo', url: movedUrl }],
      fetchFn: async (_url, init) => {
        seenHeaders.push(new Headers(init?.headers));
        return zipResponse(FEEDS[0].url, { etag: '"v2"' });
      },
    });
    assert.equal(res.status, 'updated');
    assert.equal(seenHeaders[0]?.get('if-none-match'), null);
    assert.equal(seenHeaders[0]?.get('if-modified-since'), null);
  });

  test('does not remove a lock taken over by another owner', async () => {
    const { dir, dbPath } = makeTempDbPath();
    const lockPath = `${dbPath}.lock`;
    await refreshGtfs({
      dbPath,
      feeds: [FEEDS[0]],
      fetchFn: async (url) => {
        writeFileSync(lockPath, JSON.stringify({ pid: process.pid, at: Date.now(), token: 'other-owner' }));
        return zipResponse(url, {});
      },
    });
    assert.equal(readdirSync(dir).includes('gtfs.sqlite.lock'), true);
  });

  test('importGtfs preserves temp files owned by a live PID', async () => {
    const { dbPath } = makeTempDbPath();
    const liveSibling = `${dbPath}.tmp-${process.ppid}`;
    const deadSibling = `${dbPath}.tmp-99999999`;
    writeFileSync(liveSibling, 'live');
    writeFileSync(deadSibling, 'dead');
    await importGtfs([{ agency: 'oc-transpo', source: directorySource(join(FIXTURES, 'gtfs')) }], dbPath);
    assert.equal(existsSync(liveSibling), true);
    assert.equal(existsSync(deadSibling), false);
  });
});
