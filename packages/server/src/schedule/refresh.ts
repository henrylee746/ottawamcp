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
import { type ImportSummary, importGtfs } from './import.ts';
import { SCHEMA_VERSION } from './schema.ts';
import { type GtfsSource, zipSource } from './sources.ts';

export const GTFS_URL = 'https://oct-gtfs-emasagcnfmcgeham.z01.azurefd.net/public-access/GTFSExport.zip';

const DEFAULT_INTERVAL_MS = 24 * 60 * 60_000;
const DEFAULT_RETRY_MS = 60 * 60_000;
const DEFAULT_LOCK_STALE_MS = 30 * 60_000;
const DEFAULT_TIMEOUT_MS = 120_000;

export type RefreshResult =
  | { readonly status: 'updated'; readonly summary: ImportSummary; readonly etag: string | null; readonly lastModified: string | null }
  | { readonly status: 'not_modified'; readonly etag: string | null; readonly lastModified: string | null }
  | { readonly status: 'locked' };

export type RefreshOptions = {
  readonly dbPath: string;
  readonly url?: string | undefined;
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
  | { readonly kind: 'error'; readonly error: unknown };

export type RefreshSchedulerOptions = RefreshOptions & {
  readonly intervalMs?: number | undefined;
  readonly retryMs?: number | undefined;
  readonly onEvent?: ((event: RefreshEvent) => void) | undefined;
};

export type RefreshHandle = {
  stop(): void;
};

type FeedMeta = {
  readonly etag: string | null;
  readonly lastModified: string | null;
  readonly sourceKind: string | null;
  readonly importedAt: number | null;
};

const EMPTY_META: FeedMeta = { etag: null, lastModified: null, sourceKind: null, importedAt: null };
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
    return {
      etag: values.get('source_etag') ?? null,
      lastModified: values.get('source_last_modified') ?? null,
      sourceKind: values.get('source_kind') ?? null,
      importedAt: Number.isFinite(importedMs) ? importedMs : null,
    };
  } catch {
    return EMPTY_META;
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

/** Downloads and rebuilds `dbPath` only if the remote feed changed, sharing one in-flight run per path. */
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
    url = GTFS_URL,
    force = false,
    fetchFn = fetch,
    now = Date.now,
    lockStaleMs = DEFAULT_LOCK_STALE_MS,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;
  mkdirSync(dirname(dbPath), { recursive: true });
  const lockPath = `${dbPath}.lock`;
  if (!acquireLock(lockPath, now, lockStaleMs)) return { status: 'locked' };

  const downloadPath = `${dbPath}.download-${process.pid}.zip`;
  let source: GtfsSource | null = null;
  try {
    const meta = readFeedMeta(dbPath);
    const headers = new Headers();
    if (!force) {
      if (meta.etag) headers.set('if-none-match', meta.etag);
      if (meta.lastModified) headers.set('if-modified-since', meta.lastModified);
    }

    const response = await fetchFn(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    if (response.status === 304) {
      await response.body?.cancel();
      writeCheckedAt(dbPath, now());
      return {
        status: 'not_modified',
        etag: response.headers.get('etag') ?? meta.etag,
        lastModified: response.headers.get('last-modified') ?? meta.lastModified,
      };
    }
    if (!response.ok || !response.body) {
      await response.body?.cancel();
      throw new Error(`Download failed: HTTP ${response.status}`);
    }

    await pipeline(Readable.fromWeb(response.body), createWriteStream(downloadPath));
    source = await zipSource(downloadPath);

    const etag = response.headers.get('etag');
    const lastModified = response.headers.get('last-modified');
    const timestamp = new Date(now()).toISOString();
    const extraMeta: Record<string, string> = {
      imported_at: timestamp,
      source_kind: 'url',
      source_url: url,
    };
    if (etag) extraMeta['source_etag'] = etag;
    if (lastModified) extraMeta['source_last_modified'] = lastModified;

    const summary = await importGtfs(source, dbPath, extraMeta);
    writeCheckedAt(dbPath, now());
    return { status: 'updated', summary, etag, lastModified };
  } finally {
    source?.close();
    rmSync(downloadPath, { force: true });
    rmSync(lockPath, { force: true });
  }
}

function writeCheckedAt(dbPath: string, epochMs: number): void {
  writeFileSync(`${dbPath}.checked`, `${new Date(epochMs).toISOString()}\n`, 'utf8');
}

function acquireLock(lockPath: string, now: () => number, lockStaleMs: number): boolean {
  const create = (): void => {
    const fd = openSync(lockPath, 'wx');
    try {
      writeFileSync(fd, JSON.stringify({ pid: process.pid, at: now() }));
    } catch (error) {
      closeSync(fd);
      rmSync(lockPath, { force: true });
      throw error;
    }
    closeSync(fd);
  };

  try {
    create();
    return true;
  } catch (error) {
    if (!isErrorCode(error, 'EEXIST')) throw error;
    if (!isLockStale(lockPath, now(), lockStaleMs)) return false;
    rmSync(lockPath, { force: true });
    try {
      create();
      return true;
    } catch (retryError) {
      if (isErrorCode(retryError, 'EEXIST')) return false;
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
  if (pid !== null && !isProcessAlive(pid)) return true;
  return false;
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
      switch (result.status) {
        case 'updated':
          options.onEvent?.({ kind: 'updated', summary: result.summary });
          break;
        case 'not_modified':
          options.onEvent?.({ kind: 'not_modified' });
          break;
        case 'locked':
          options.onEvent?.({ kind: 'locked' });
          break;
      }
      scheduleNext(intervalMs);
    } catch (error) {
      if (stopped) return;
      options.onEvent?.({ kind: 'error', error });
      scheduleNext(Math.min(retryMs, intervalMs));
    }
  }

  let initialDelay = intervalMs;
  if (!shouldSkip()) {
    const last = lastCheckedAt(options.dbPath);
    initialDelay = last === null ? 0 : Math.min(intervalMs, Math.max(0, intervalMs - (now() - last)));
  }
  scheduleNext(initialDelay);

  return {
    stop() {
      stopped = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    },
  };
}
