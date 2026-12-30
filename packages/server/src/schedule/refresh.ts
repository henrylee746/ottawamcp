import { randomUUID } from 'node:crypto';
import {
  closeSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { type Agency, AgencySchema } from './agency.ts';
import { type Feed, feedCalendarRunsOn, type ImportSummary, importGtfs } from './import.ts';
import { SCHEMA_VERSION } from './schema.ts';
import { ACTIVE_SERVICES, runningServiceDate, serviceDateParams, toGtfsDate } from './service-day.ts';
import { zipSource } from './sources.ts';

export type FeedUrl = { readonly agency: Agency; readonly url: string };

/** Every agency's GTFS export. The first one's time zone is the timetable's. */
export const GTFS_FEEDS: readonly [FeedUrl, ...FeedUrl[]] = [
  { agency: 'oc-transpo', url: 'https://oct-gtfs-emasagcnfmcgeham.z01.azurefd.net/public-access/GTFSExport.zip' },
  { agency: 'sto', url: 'https://contenu.sto.ca/GTFS/GTFS.zip' },
];

const DEFAULT_INTERVAL_MS = 24 * 60 * 60_000;
const DEFAULT_RETRY_MS = 60 * 60_000;
const DEFAULT_LOCK_STALE_MS = 30 * 60_000;
const DEFAULT_TIMEOUT_MS = 120_000;

export type RefreshResult =
  | { readonly status: 'updated'; readonly summary: ImportSummary }
  | { readonly status: 'not_modified' }
  | { readonly status: 'locked' }
  /** A new export has no service on `date`, which is still running, so the current timetable stays. */
  | { readonly status: 'waiting'; readonly agency: Agency; readonly date: number };

export type RefreshOptions = {
  readonly dbPath: string;
  readonly feeds?: readonly [FeedUrl, ...FeedUrl[]] | undefined;
  readonly force?: boolean | undefined;
  readonly fetchFn?: typeof fetch | undefined;
  readonly now?: (() => number) | undefined;
  readonly lockStaleMs?: number | undefined;
  readonly timeoutMs?: number | undefined;
};

export type RefreshEvent =
  | { readonly kind: 'updated'; readonly summary: ImportSummary }
  | { readonly kind: 'not_modified' }
  | { readonly kind: 'locked' }
  | { readonly kind: 'waiting'; readonly agency: Agency; readonly date: number }
  | { readonly kind: 'error'; readonly error: unknown };

export type RefreshSchedulerOptions = RefreshOptions & {
  readonly intervalMs?: number | undefined;
  readonly retryMs?: number | undefined;
  readonly onEvent?: ((event: RefreshEvent) => void) | undefined;
};

export type RefreshHandle = {
  stop(): void;
};

/** What a conditional request for one feed sends. */
type Validators = { readonly url: string | null; readonly etag: string | null; readonly lastModified: string | null };

type FeedMeta = {
  readonly validators: ReadonlyMap<Agency, Validators>;
  readonly sourceKind: string | null;
  readonly importedAt: number | null;
};

const EMPTY_META: FeedMeta = { validators: new Map(), sourceKind: null, importedAt: null };
const inFlight = new Map<string, Promise<RefreshResult>>();

/** Reads conditional-request validators and provenance from an existing schedule database. */
export function readFeedMeta(dbPath: string): FeedMeta {
  if (!existsSync(dbPath)) return EMPTY_META;
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    if (db.prepare('PRAGMA user_version').get()?.['user_version'] !== SCHEMA_VERSION) return EMPTY_META;
    const rows = db.prepare('SELECT key, value FROM meta').all();
    const values = new Map<string, string>();
    for (const row of rows) {
      if (typeof row['key'] === 'string' && typeof row['value'] === 'string') values.set(row['key'], row['value']);
    }
    const importedRaw = values.get('imported_at');
    const importedMs = importedRaw === undefined ? Number.NaN : Date.parse(importedRaw);
    const validators = new Map(
      AgencySchema.options.map((agency) => [
        agency,
        {
          url: values.get(`source_url:${agency}`) ?? null,
          etag: values.get(`source_etag:${agency}`) ?? null,
          lastModified: values.get(`source_last_modified:${agency}`) ?? null,
        },
      ]),
    );
    return {
      validators,
      sourceKind: values.get('source_kind') ?? null,
      importedAt: Number.isFinite(importedMs) ? importedMs : null,
    };
  } catch {
    return EMPTY_META;
  } finally {
    if (db?.isOpen) db.close();
  }
}

function runningService(dbPath: string, now: number): { readonly date: Temporal.PlainDate; readonly agencies: ReadonlySet<Agency> } | null {
  if (!existsSync(dbPath)) return null;
  let db: DatabaseSync | null = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    if (db.prepare('PRAGMA user_version').get()?.['user_version'] !== SCHEMA_VERSION) return null;
    const timezone = String(db.prepare("SELECT value FROM meta WHERE key = 'timezone'").get()?.['value']);
    const date = runningServiceDate(Temporal.Instant.fromEpochMilliseconds(now), timezone);
    const serving = db.prepare(`
      WITH ${ACTIVE_SERVICES}
      SELECT DISTINCT r.agency FROM trips t JOIN routes r ON r.id = t.route
      WHERE t.service IN (SELECT service FROM active)
    `);
    return { date, agencies: new Set(serving.all(serviceDateParams(date)).map((row) => AgencySchema.parse(row['agency']))) };
  } catch {
    return null;
  } finally {
    if (db?.isOpen) db.close();
  }
}

/** Returns the last time `dbPath` was verified or imported, in epoch milliseconds. */
export function lastCheckedAt(dbPath: string): number | null {
  try {
    const checked = Date.parse(readFileSync(`${dbPath}.checked`, 'utf8').trim());
    if (Number.isFinite(checked)) return checked;
  } catch {
    // Fall back to database metadata or mtime when no .checked marker exists yet.
  }
  const importedAt = readFeedMeta(dbPath).importedAt;
  if (importedAt !== null) return importedAt;
  return statSync(dbPath, { throwIfNoEntry: false })?.mtimeMs ?? null;
}

/** Downloads every feed and rebuilds `dbPath` only if one of them changed, sharing one in-flight run per path. */
export function refreshGtfs(options: RefreshOptions): Promise<RefreshResult> {
  const key = resolve(options.dbPath);
  const existing = inFlight.get(key);
  if (existing) return existing;
  const pending = runRefresh(options).finally(() => {
    if (inFlight.get(key) === pending) inFlight.delete(key);
  });
  inFlight.set(key, pending);
  return pending;
}

async function runRefresh(options: RefreshOptions): Promise<RefreshResult> {
  const {
    dbPath,
    feeds = GTFS_FEEDS,
    force = false,
    fetchFn = fetch,
    now = Date.now,
    lockStaleMs = DEFAULT_LOCK_STALE_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;
  mkdirSync(dirname(dbPath), { recursive: true });
  const lockPath = `${dbPath}.lock`;
  const lockToken = acquireLock(lockPath, now, lockStaleMs);
  if (lockToken === null) return { status: 'locked' };

  const meta = readFeedMeta(dbPath);
  const downloads = new Map<Agency, string>();
  const extraMeta: Record<string, string> = { imported_at: new Date(now()).toISOString(), source_kind: 'url' };
  /** Saves the feed's zip next to `dbPath` and returns true, or returns false when it has not changed since it was imported. */
  async function download({ agency, url }: FeedUrl, conditional: boolean): Promise<boolean> {
    const headers = new Headers();
    const stored = meta.validators.get(agency);
    if (conditional && stored?.url === url && stored.etag) headers.set('if-none-match', stored.etag);
    if (conditional && stored?.url === url && stored.lastModified) headers.set('if-modified-since', stored.lastModified);
    const response = await fetchFn(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    if (response.status === 304) {
      await response.body?.cancel();
      return false;
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(`Download of ${url} failed: HTTP ${response.status}`);
    }
    const path = `${dbPath}.download-${process.pid}-${agency}.zip`;
    downloads.set(agency, path);
    await pipeline(Readable.fromWeb(response.body), createWriteStream(path));
    extraMeta[`source_url:${agency}`] = url;
    const etag = response.headers.get('etag');
    const lastModified = response.headers.get('last-modified');
    if (etag) extraMeta[`source_etag:${agency}`] = etag;
    if (lastModified) extraMeta[`source_last_modified:${agency}`] = lastModified;
    return true;
  }

  const sources: Feed[] = [];
  try {
    let changed = false;
    for (const feed of feeds) changed = (await download(feed, !force)) || changed;
    if (!changed) {
      writeCheckedAt(dbPath, now());
      return { status: 'not_modified' };
    }
    // The database holds every feed, so one that has not changed is downloaded again to rebuild it.
    for (const feed of feeds) if (!downloads.has(feed.agency)) await download(feed, false);
    for (const { agency } of feeds) sources.push({ agency, source: await zipSource(downloads.get(agency)!) });
    const running = force ? null : runningService(dbPath, now());
    for (const { agency, source } of sources) {
      if (running?.agencies.has(agency) && !(await feedCalendarRunsOn(source, running.date))) {
        writeCheckedAt(dbPath, now());
        return { status: 'waiting', agency, date: toGtfsDate(running.date) };
      }
    }
    const summary = await importGtfs(sources, dbPath, extraMeta);
    writeCheckedAt(dbPath, now());
    return { status: 'updated', summary };
  } finally {
    for (const { source } of sources) {
      try {
        source.close();
      } catch {
        // Continue releasing downloads and the lock even if closing one zip fails.
      }
    }
    for (const path of downloads.values()) {
      try {
        rmSync(path, { force: true });
      } catch {
        // Continue releasing the lock even if a download cannot be removed yet.
      }
    }
    releaseLock(lockPath, lockToken);
  }
}

function writeCheckedAt(dbPath: string, epochMs: number): void {
  writeFileSync(`${dbPath}.checked`, `${new Date(epochMs).toISOString()}\n`, 'utf8');
}

function releaseLock(lockPath: string, token: string): void {
  try {
    const parsed = JSON.parse(readFileSync(lockPath, 'utf8')) as { token?: unknown };
    if (parsed.token !== token) return;
    rmSync(lockPath, { force: true });
  } catch {
    // Missing or unreadable lock means we no longer own it.
  }
}

function acquireLock(lockPath: string, now: () => number, lockStaleMs: number): string | null {
  const token = randomUUID();
  const create = (): void => {
    const fd = openSync(lockPath, 'wx');
    try {
      writeFileSync(fd, JSON.stringify({ pid: process.pid, at: now(), token }));
    } catch (error) {
      closeSync(fd);
      rmSync(lockPath, { force: true });
      throw error;
    }
    closeSync(fd);
  };

  try {
    create();
    return token;
  } catch (error) {
    if (!isErrorCode(error, 'EEXIST')) throw error;
    if (!isLockStale(lockPath, now(), lockStaleMs)) return null;
    rmSync(lockPath, { force: true });
    try {
      create();
      return token;
    } catch (retryError) {
      if (isErrorCode(retryError, 'EEXIST')) return null;
      throw retryError;
    }
  }
}

function isLockStale(lockPath: string, currentMs: number, lockStaleMs: number): boolean {
  let pid: number | null = null;
  let at: number | null = null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(lockPath, 'utf8'));
    if (parsed && typeof parsed === 'object') {
      const record = parsed as Record<string, unknown>;
      if (typeof record['pid'] === 'number' && Number.isInteger(record['pid']) && record['pid'] > 0) pid = record['pid'];
      if (typeof record['at'] === 'number' && Number.isFinite(record['at'])) at = record['at'];
    }
  } catch {
    // Missing or partially written lock file falls back to mtime below.
  }

  if (at === null) {
    const stat = statSync(lockPath, { throwIfNoEntry: false });
    if (!stat) return true;
    at = stat.mtimeMs;
  }
  if (currentMs - at > lockStaleMs) return true;
  return pid !== null && !isProcessAlive(pid);
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !isErrorCode(error, 'ESRCH');
  }
}

function isErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

/** Schedules periodic conditional GTFS checks with `.unref()` so the timer never blocks exit. */
export function startGtfsRefresh(options: RefreshSchedulerOptions): RefreshHandle {
  const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS;
  const retryMs = options.retryMs ?? DEFAULT_RETRY_MS;
  const now = options.now ?? Date.now;

  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const shouldSkip = () => !existsSync(options.dbPath) || readFeedMeta(options.dbPath).sourceKind === 'zip';

  const scheduleNext = (delayMs: number) => {
    if (stopped) return;
    timer = setTimeout(() => {
      timer = null;
      void tick();
    }, Math.max(0, delayMs));
    timer.unref();
  };

  async function tick(): Promise<void> {
    if (stopped) return;
    if (shouldSkip()) {
      scheduleNext(intervalMs);
      return;
    }
    try {
      const result = await refreshGtfs(options);
      if (stopped) return;
      options.onEvent?.(
        result.status === 'updated'
          ? { kind: 'updated', summary: result.summary }
          : result.status === 'waiting'
            ? { kind: 'waiting', agency: result.agency, date: result.date }
            : { kind: result.status },
      );
      scheduleNext(result.status === 'waiting' ? Math.min(retryMs, intervalMs) : intervalMs);
    } catch (error) {
      if (stopped) return;
      options.onEvent?.({ kind: 'error', error });
      scheduleNext(Math.min(retryMs, intervalMs));
    }
  }

  let initialDelay = intervalMs;
  if (!shouldSkip()) {
    const last = lastCheckedAt(options.dbPath);
    initialDelay = last === null ? 0 : Math.min(retryMs, intervalMs, Math.max(0, intervalMs - (now() - last)));
  }
  scheduleNext(initialDelay);

  return {
    stop() {
      stopped = true;
      if (timer !== null) clearTimeout(timer);
    },
  };
}
