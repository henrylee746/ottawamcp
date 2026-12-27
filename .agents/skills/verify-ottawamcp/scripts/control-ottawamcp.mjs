#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer as createNetServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const REPO_ROOT = resolve(import.meta.dirname, '..', '..', '..', '..');
const SERVER_BIN = join(REPO_ROOT, 'packages/server/dist/bin.js');
const WEB_BUILD_ID = join(REPO_ROOT, 'packages/web/.next/BUILD_ID');
const findPackageFile = (pkgDir, relPath) => {
  const local = join(REPO_ROOT, pkgDir, 'node_modules', relPath);
  return existsSync(local) ? local : join(REPO_ROOT, 'node_modules', relPath);
};
const NEXT_BIN = findPackageFile('packages/web', 'next/dist/bin/next');
const DEFAULT_DB = join(REPO_ROOT, 'packages/server/data/gtfs.sqlite');
const DEFAULT_STREETS_DB = join(REPO_ROOT, 'packages/server/data/streets.sqlite');
const USER_DATA_DIR = join(process.env['XDG_DATA_HOME'] || join(homedir(), '.local', 'share'), 'ottawamcp');
const USER_GTFS_DB = join(USER_DATA_DIR, 'gtfs.sqlite');
const USER_STREETS_DB = join(USER_DATA_DIR, 'streets.sqlite');
const FIXTURE_GTFS = join(REPO_ROOT, 'packages/server/test/fixtures/gtfs');
const FIXTURE_STO_GTFS = join(REPO_ROOT, 'packages/server/test/fixtures/sto-gtfs');

function findExistingFile(candidates) {
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return resolve(candidate);
  }
  return null;
}

function findGtfsDb() {
  return findExistingFile([process.env['OTTAWA_GTFS_DB'], DEFAULT_DB, USER_GTFS_DB]);
}

function findStreetsDb() {
  if (process.env['OTTAWA_STREETS_DB'] !== undefined) {
    const raw = process.env['OTTAWA_STREETS_DB'];
    return raw ? resolve(raw) : null;
  }
  return findExistingFile([DEFAULT_STREETS_DB, USER_STREETS_DB]);
}

function inspectStreetsDb(streetsPath) {
  if (!streetsPath || !existsSync(streetsPath)) {
    return { streetsPath: streetsPath ?? null, streetsExists: false, hasBikeGraph: false };
  }
  let db = null;
  try {
    db = new DatabaseSync(streetsPath, { readOnly: true });
    const row = db.prepare("SELECT 1 FROM arrays WHERE name = 'bike_lat'").get();
    return { streetsPath, streetsExists: true, hasBikeGraph: Boolean(row) };
  } catch {
    return { streetsPath, streetsExists: true, hasBikeGraph: false };
  } finally {
    if (db?.isOpen) db.close();
  }
}

const CLIENT_MOD = pathToFileURL(findPackageFile('packages/server', '@modelcontextprotocol/client/dist/index.mjs')).href;
const STDIO_MOD = pathToFileURL(findPackageFile('packages/server', '@modelcontextprotocol/client/dist/stdio.mjs')).href;
const IMPORT_MOD = pathToFileURL(join(REPO_ROOT, 'packages/server/dist/schedule/import.js')).href;
const SOURCES_MOD = pathToFileURL(join(REPO_ROOT, 'packages/server/dist/schedule/sources.js')).href;

const SKIPPED_AX_ROLES = new Set(['none', 'generic', 'inlinetextbox', 'layouttable', 'layouttablecell', 'layouttablerow']);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sanitizeRunId(raw) {
  const id = raw || 'default';
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) {
    throw new Error(`Invalid --run "${id}". Use only letters, numbers, "-" and "_".`);
  }
  return id;
}

function runPaths(runId, evidenceOverride) {
  const baseTmp = process.platform === 'win32' ? tmpdir() : '/tmp';
  const runDir = process.env['OTTAWA_VERIFY_DIR'] || join(baseTmp, `ottawamcp-verify-${runId}`);
  const evidenceDir =
    evidenceOverride || process.env['OTTAWA_VERIFY_EVIDENCE'] || join(baseTmp, 'ottawamcp-evidence', runId);
  return { runDir, statePath: join(runDir, 'state.json'), evidenceDir };
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code !== 'ESRCH';
  }
}

async function killPidGroup(pid) {
  if (!isAlive(pid)) return;
  if (process.platform === 'win32') {
    try {
      execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {}
    }
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline && isAlive(pid)) await sleep(100);
    return;
  }
  const signal = (sig) => {
    try {
      process.kill(-pid, sig);
    } catch {
      try {
        process.kill(pid, sig);
      } catch {}
    }
  };
  signal('SIGTERM');
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline && isAlive(pid)) await sleep(100);
  if (isAlive(pid)) signal('SIGKILL');
}

function currentGitSha() {
  return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
}

function findChrome() {
  const fromEnv = process.env['CHROME_PATH'];
  if (fromEnv) {
    if (!existsSync(fromEnv)) throw new Error(`CHROME_PATH does not exist: ${fromEnv}`);
    return fromEnv;
  }
  const cacheDirs =
    process.platform === 'win32'
      ? [join(process.env['LOCALAPPDATA'] || join(homedir(), 'AppData/Local'), 'ms-playwright')]
      : [join(homedir(), 'Library/Caches/ms-playwright'), join(homedir(), '.cache/ms-playwright')];
  for (const cacheDir of cacheDirs) {
    if (!existsSync(cacheDir)) continue;
    const dirs = readdirSync(cacheDir)
      .filter((d) => d.startsWith('chromium-'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const candidates = [
        join(cacheDir, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        join(cacheDir, dir, 'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        join(cacheDir, dir, 'chrome-linux/chrome'),
        join(cacheDir, dir, 'chrome-win64/chrome.exe'),
        join(cacheDir, dir, 'chrome-win/chrome.exe'),
      ];
      for (const candidate of candidates) {
        if (existsSync(candidate)) return candidate;
      }
    }
  }
  const appCandidates =
    process.platform === 'win32'
      ? [
          join(process.env['PROGRAMFILES'] || '', 'Google/Chrome/Application/chrome.exe'),
          join(process.env['PROGRAMFILES(X86)'] || '', 'Google/Chrome/Application/chrome.exe'),
          join(process.env['LOCALAPPDATA'] || '', 'Google/Chrome/Application/chrome.exe'),
        ]
      : [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ];
  for (const app of appCandidates) {
    if (app && existsSync(app)) return app;
  }
  const lookup = process.platform === 'win32' ? 'where' : 'which';
  for (const cmd of ['google-chrome', 'chromium', 'chromium-browser', 'chrome']) {
    try {
      const found = execFileSync(lookup, [cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean);
      if (found) return found;
    } catch {}
  }
  throw new Error('No Chrome/Chromium binary found. Install Playwright Chromium or set CHROME_PATH.');
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const srv = createNetServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close(() => reject(new Error('Could not allocate ephemeral port')));
        return;
      }
      const { port } = addr;
      srv.close((err) => (err ? reject(err) : resolvePort(port)));
    });
  });
}

function readState(runId) {
  const { runDir, statePath } = runPaths(runId);
  if (!existsSync(statePath)) {
    throw new Error(`No active run "${runId}" (${statePath} does not exist). Run "launch --run ${runId}" first.`);
  }
  return { runDir, statePath, state: JSON.parse(readFileSync(statePath, 'utf8')) };
}

/** A run directory is ours to delete only if launch wrote state.json into it, or nothing is in it. */
function isForeignDir(runDir, statePath) {
  return existsSync(runDir) && !existsSync(statePath) && readdirSync(runDir).length > 0;
}

function ensureBuilt() {
  if (!existsSync(SERVER_BIN) || !existsSync(WEB_BUILD_ID)) {
    throw new Error('Built artifacts are missing. Run `bun run build` in the repository root first.');
  }
}

async function waitForWebReady(url, webProc) {
  const deadline = Date.now() + 20_000;
  let lastError = 'timeout';
  while (Date.now() < deadline) {
    if (webProc.exitCode !== null) {
      throw new Error(`Next.js server exited early with code ${webProc.exitCode}.`);
    }
    try {
      const [pageRes, toolRes] = await Promise.all([
        fetch(`${url}/en`, { signal: AbortSignal.timeout(2000) }),
        fetch(`${url}/api/tools`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ tool: 'find_stop', arguments: { query: '3000', limit: 1 } }),
          signal: AbortSignal.timeout(2000),
        }),
      ]);
      if (pageRes.status === 200 && toolRes.status === 200) {
        const json = await toolRes.json();
        if (json && typeof json === 'object' && 'ok' in json) return;
      }
      lastError = `HTTP ${pageRes.status} /api/tools ${toolRes.status}`;
    } catch (err) {
      lastError = String(err);
    }
    await sleep(200);
  }
  throw new Error(`Web app at ${url} did not become ready within 20s (${lastError}).`);
}

function appPage(list) {
  const pages = list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl);
  return pages.find((t) => /^https?:/.test(t.url ?? '')) ?? pages[0];
}

async function closeChromePages(cdpPort, list) {
  for (const target of list) {
    if (target.type === 'page' && String(target.url ?? '').startsWith('chrome://') && target.id) {
      await fetch(`http://127.0.0.1:${cdpPort}/json/close/${target.id}`).catch(() => {});
    }
  }
}

async function waitForCdpTarget(cdpPort, chromeProc) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (chromeProc.exitCode !== null) {
      throw new Error(`Chrome exited early with code ${chromeProc.exitCode}.`);
    }
    try {
      const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`, { signal: AbortSignal.timeout(1500) });
      if (res.ok) {
        const list = await res.json();
        await closeChromePages(cdpPort, list);
        const page = appPage(list);
        if (page) return page;
      }
    } catch {}
    await sleep(150);
  }
  throw new Error(`Chrome CDP on port ${cdpPort} did not expose a page target within 30s.`);
}

async function cmdLaunch(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      run: { type: 'string' },
      port: { type: 'string' },
      db: { type: 'string' },
      fixture: { type: 'boolean' },
      'no-db': { type: 'boolean' },
      'no-browser': { type: 'boolean' },
      evidence: { type: 'string' },
    },
  });
  ensureBuilt();
  const runId = sanitizeRunId(values.run ?? process.env['OTTAWA_VERIFY_RUN']);
  const { runDir, statePath, evidenceDir } = runPaths(runId, values.evidence);

  if (existsSync(statePath)) {
    const prev = JSON.parse(readFileSync(statePath, 'utf8'));
    if (isAlive(prev.webPid) || isAlive(prev.chromePid)) {
      throw new Error(
        `Run "${runId}" already has active processes (web=${prev.webPid}, chrome=${prev.chromePid}). Run cleanup or use another --run.`,
      );
    }
    rmSync(runDir, { recursive: true, force: true });
  }
  if (isForeignDir(runDir, statePath)) {
    throw new Error(`${runDir} is not empty and holds no state.json. Refusing to use it as a run directory.`);
  }

  const modeFlags = [values.db !== undefined, Boolean(values.fixture), Boolean(values['no-db'])].filter(Boolean).length;
  if (modeFlags > 1) throw new Error('Specify at most one of --db, --fixture, or --no-db.');

  const noBrowser = Boolean(values['no-browser']);
  const chromeBin = noBrowser ? null : findChrome();
  mkdirSync(runDir, { recursive: true });
  mkdirSync(evidenceDir, { recursive: true });

  let webProc = null;
  let chromeProc = null;
  // Written before anything starts and after each spawn, so cleanup can stop an interrupted launch.
  const state = { runId, evidenceDir };
  const saveState = (fields) => writeFileSync(statePath, `${JSON.stringify(Object.assign(state, fields), null, 2)}\n`);
  try {
    saveState({});
    let dbPath = join(runDir, 'gtfs.sqlite');
    let dbMode;
    let dbSource = null;
    const discoveredGtfs = !values.db && !values.fixture && !values['no-db'] ? findGtfsDb() : null;
    if (values['no-db']) {
      dbPath = join(runDir, 'missing.sqlite');
      dbMode = 'no-db';
    } else if (values.fixture || (!values.db && !discoveredGtfs)) {
      if (!values.fixture) {
        console.error(
          `Warning: no gtfs.sqlite found (checked OTTAWA_GTFS_DB, ${DEFAULT_DB}, ${USER_GTFS_DB}); falling back to fixture timetable. Pass --db or --fixture explicitly.`,
        );
      }
      const [{ importGtfs }, { directorySource }] = await Promise.all([import(IMPORT_MOD), import(SOURCES_MOD)]);
      const feeds = [
        { agency: 'oc-transpo', source: directorySource(FIXTURE_GTFS) },
        { agency: 'sto', source: directorySource(FIXTURE_STO_GTFS) },
      ];
      await importGtfs(feeds, dbPath, {
        imported_at: new Date().toISOString(),
        source_kind: 'zip',
      });
      dbMode = 'fixture';
    } else {
      const sourceDb = values.db ? resolve(values.db) : discoveredGtfs;
      if (!existsSync(sourceDb)) throw new Error(`Database not found: ${sourceDb}`);
      copyFileSync(sourceDb, dbPath);
      dbMode = 'copy';
      dbSource = sourceDb;
    }

    const streetsInfo = inspectStreetsDb(findStreetsDb());
    if (!values.fixture && !values['no-db'] && process.env['OTTAWA_STREETS_DB'] === undefined) {
      if (!streetsInfo.streetsExists) {
        console.error(
          `Warning: no streets.sqlite found (checked OTTAWA_STREETS_DB, ${DEFAULT_STREETS_DB}, ${USER_STREETS_DB}); walks and bike rides will use straight-line estimates. Run bun run build:streets.`,
        );
      } else if (!streetsInfo.hasBikeGraph) {
        console.error(
          `Warning: ${streetsInfo.streetsPath} has no bike graph (bike_lat missing); bike rides will use straight-line estimates. Run bun run build:streets.`,
        );
      }
    }

    const webPort = values.port ? Number(values.port) : await freePort();
    if (!Number.isInteger(webPort) || webPort <= 0) throw new Error(`Invalid --port: ${values.port}`);
    const cdpPort = noBrowser ? null : await freePort();
    const url = `http://127.0.0.1:${webPort}`;

    const webEnv = {
      ...process.env,
      OTTAWA_GTFS_DB: dbPath,
      OTTAWA_GTFS_AUTO_REFRESH: '0',
    };
    if (streetsInfo.streetsPath) webEnv['OTTAWA_STREETS_DB'] = streetsInfo.streetsPath;
    else delete webEnv['OTTAWA_STREETS_DB'];

    const webLogFd = openSync(join(runDir, 'web.log'), 'a');
    webProc = spawn(process.execPath, [NEXT_BIN, 'start', '--hostname', '127.0.0.1', '--port', String(webPort)], {
      cwd: join(REPO_ROOT, 'packages/web'),
      detached: true,
      windowsHide: true,
      stdio: ['ignore', webLogFd, webLogFd],
      env: webEnv,
    });
    closeSync(webLogFd);
    webProc.unref();
    saveState({ webPid: webProc.pid, noBrowser });

    await waitForWebReady(url, webProc);

    if (!noBrowser) {
      const profileDir = join(runDir, 'chrome-profile');
      mkdirSync(profileDir, { recursive: true });
      const chromeLogFd = openSync(join(runDir, 'chrome.log'), 'a');
      chromeProc = spawn(
        chromeBin,
        [
          '--headless=new',
          '--no-first-run',
          '--no-default-browser-check',
          '--disable-background-networking',
          ...(process.env['CI'] ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
          `--remote-debugging-port=${cdpPort}`,
          `--user-data-dir=${profileDir}`,
          '--window-size=1280,900',
          'about:blank',
        ],
        { detached: true, windowsHide: true, stdio: ['ignore', chromeLogFd, chromeLogFd] },
      );
      closeSync(chromeLogFd);
      chromeProc.unref();
      saveState({ chromePid: chromeProc.pid });

      await waitForCdpTarget(cdpPort, chromeProc);
    }

    saveState({
      url,
      webPort,
      cdpPort,
      dbPath,
      dbMode,
      dbSource,
      ...streetsInfo,
      gitSha: currentGitSha(),
      startedAt: new Date().toISOString(),
    });
    console.log(JSON.stringify(state, null, 2));
  } catch (error) {
    if (chromeProc?.pid) await killPidGroup(chromeProc.pid);
    if (webProc?.pid) await killPidGroup(webProc.pid);
    rmSync(runDir, { recursive: true, force: true });
    throw error;
  }
}

async function cmdDoctor(argv) {
  const { values } = parseArgs({ args: argv, options: { run: { type: 'string' } } });
  const runId = sanitizeRunId(values.run ?? process.env['OTTAWA_VERIFY_RUN']);
  const { state } = readState(runId);

  const webAlive = isAlive(state.webPid);
  const chromeAlive = state.noBrowser ? null : isAlive(state.chromePid);
  const builtServer = existsSync(SERVER_BIN);
  const builtWeb = existsSync(WEB_BUILD_ID);
  const gitSha = currentGitSha();
  const gitMatches = gitSha === state.gitSha;

  let pageStatus = null;
  let pageOk = false;
  let toolsStatus = null;
  let dbReady = false;
  let dbErrorCode = null;
  let feedRange = null;
  let cdpOk = state.noBrowser ? null : false;

  if (existsSync(state.dbPath)) {
    let db = null;
    try {
      db = new DatabaseSync(state.dbPath, { readOnly: true });
      const rows = db.prepare("SELECT key, value FROM meta WHERE key IN ('feed_start', 'feed_end')").all();
      const map = Object.fromEntries(rows.map((r) => [r['key'], r['value']]));
      if (map['feed_start'] && map['feed_end']) feedRange = `${map['feed_start']}-${map['feed_end']}`;
    } catch {} finally {
      if (db?.isOpen) db.close();
    }
  }

  try {
    const res = await fetch(`${state.url}/en`, { signal: AbortSignal.timeout(3000) });
    pageStatus = res.status;
    const html = await res.text();
    pageOk = res.status === 200 && html.includes('Plan an Ottawa trip');
  } catch {}

  try {
    const res = await fetch(`${state.url}/api/tools`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tool: 'find_stop', arguments: { query: '3000', limit: 1 } }),
      signal: AbortSignal.timeout(3000),
    });
    toolsStatus = res.status;
    const body = await res.json();
    dbReady = Boolean(body?.ok);
    dbErrorCode = body?.error?.code ?? null;
  } catch {}

  if (!state.noBrowser) {
    try {
      const res = await fetch(`http://127.0.0.1:${state.cdpPort}/json/list`, { signal: AbortSignal.timeout(2000) });
      if (res.ok) {
        const list = await res.json();
        cdpOk = list.some((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      }
    } catch {}
  }

  const streetsInfo = inspectStreetsDb(state.streetsPath ?? null);
  const dbCheckOk = state.dbMode === 'no-db' ? dbErrorCode === 'NO_DATABASE' : dbReady;
  const viewportHeld = !state.viewport || isAlive(state.viewportPid);
  const browserOk = state.noBrowser || (chromeAlive && cdpOk);
  const healthy = viewportHeld && webAlive && browserOk && builtServer && builtWeb && gitMatches && pageOk && toolsStatus === 200 && dbCheckOk;

  console.log(
    JSON.stringify(
      {
        healthy,
        runId: state.runId,
        url: state.url,
        dbMode: state.dbMode,
        dbSource: state.dbSource ?? null,
        dbPath: state.dbPath,
        ...streetsInfo,
        feedRange,
        checks: { viewportHeld, webAlive, chromeAlive, builtServer, builtWeb, gitMatches, pageStatus, pageOk, toolsStatus, dbReady, dbErrorCode, cdpOk },
      },
      null,
      2,
    ),
  );
  if (!healthy) process.exitCode = 1;
}

async function applyViewportOverride(cdp, viewport) {
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: viewport.width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: Boolean(viewport.mobile),
  });
  // Wait two frames so CSS media queries and MapLibre ResizeObserver settle before measuring or screenshotting.
  await cdp.send('Runtime.evaluate', {
    expression: 'new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))',
    awaitPromise: true,
  });
}

/**
 * Chrome drops device emulation when the session that set it disconnects, so a background
 * process keeps one session open. It exits by itself when Chrome closes the socket.
 */
async function cmdHoldViewport(argv) {
  const { values } = parseArgs({ args: argv, options: { run: { type: 'string' } } });
  const { state } = readState(sanitizeRunId(values.run));
  const cdp = await connectCdp(state);
  await applyViewportOverride(cdp, state.viewport);
  process.stdout.write('held\n');
}

async function holdViewport(runId) {
  const holder = spawn(process.execPath, [import.meta.filename, '__hold-viewport', '--run', runId], {
    detached: true,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  await new Promise((done, fail) => {
    holder.stdout.once('data', done);
    holder.once('exit', (code) => fail(new Error(`Viewport holder exited early with code ${code}.`)));
  });
  holder.stdout.destroy();
  holder.unref();
  return holder.pid;
}

async function connectCdp(state) {
  const listed = await (await fetch(`http://127.0.0.1:${state.cdpPort}/json/list`)).json();
  await closeChromePages(state.cdpPort, listed);
  const list = await (await fetch(`http://127.0.0.1:${state.cdpPort}/json/list`)).json();
  const target = appPage(list);
  if (!target) throw new Error('No open browser page target found.');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener('open', res, { once: true });
    ws.addEventListener('error', (e) => rej(new Error(`CDP socket error: ${e.message ?? 'unknown'}`)), { once: true });
  });
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (!msg.id) return;
    const entry = pending.get(msg.id);
    if (!entry) return;
    pending.delete(msg.id);
    if (msg.error) entry.reject(new Error(`${entry.method}: ${msg.error.message}`));
    else entry.resolve(msg.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolveCall, rejectCall) => {
      const id = ++seq;
      pending.set(id, { method, resolve: resolveCall, reject: rejectCall });
      ws.send(JSON.stringify({ id, method, params }));
    });
  await send('Page.enable');
  await send('DOM.enable');
  await send('Runtime.enable');
  await send('Accessibility.enable');
  return { send, close: () => ws.close() };
}

function normText(value) {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}

function roleMatches(nodeRole, wantedRole) {
  const actual = String(nodeRole ?? '').toLowerCase();
  const target = String(wantedRole ?? '').toLowerCase();
  if (actual === target) return true;
  if (target === 'button' && actual === 'disclosuretriangle') return true;
  return false;
}

function findAxMatches(nodes, { role, name, exact }) {
  const targetName = name !== undefined ? normText(name).toLowerCase() : null;
  const candidates = nodes.filter((node) => {
    if (node.ignored || !node.backendDOMNodeId) return false;
    if (role && !roleMatches(node.role?.value, role)) return false;
    if (targetName === null) return true;
    const actualName = normText(node.name?.value).toLowerCase();
    return exact ? actualName === targetName : actualName.includes(targetName);
  });
  if (targetName === null || exact) return candidates;
  const exactHits = candidates.filter((node) => normText(node.name?.value).toLowerCase() === targetName);
  return exactHits.length > 0 ? exactHits : candidates;
}

async function resolveElement(cdp, backendNodeId) {
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId });
  if (!object?.objectId) throw new Error('Resolved DOM node has no objectId.');
  return object.objectId;
}

async function evalOnNode(cdp, backendNodeId, fnSource, args = []) {
  const objectId = await resolveElement(cdp, backendNodeId);
  const res = await cdp.send('Runtime.callFunctionOn', {
    objectId,
    functionDeclaration: fnSource,
    arguments: args.map((value) => ({ value })),
    returnByValue: true,
  });
  if (res.exceptionDetails) {
    throw new Error(res.exceptionDetails.text || 'Runtime.callFunctionOn failed');
  }
  return res.result?.value;
}

function formatAxTree(nodes) {
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const roots = nodes.filter((n) => !n.parentId || !byId.has(n.parentId));
  const lines = [];

  function propSummary(node) {
    const attrs = [];
    for (const prop of node.properties ?? []) {
      const v = prop.value?.value;
      if (prop.name === 'checked' && (v === 'true' || v === true || v === 'mixed')) attrs.push(`checked=${v}`);
      else if (prop.name === 'selected' && v === true) attrs.push('selected');
      else if (prop.name === 'expanded' && typeof v === 'boolean') attrs.push(`expanded=${v}`);
      else if (prop.name === 'disabled' && v === true) attrs.push('disabled');
      else if (prop.name === 'level' && typeof v === 'number') attrs.push(`level=${v}`);
    }
    const val = normText(node.value?.value);
    if (val) attrs.push(`value=${JSON.stringify(val)}`);
    return attrs.length > 0 ? ` [${attrs.join(', ')}]` : '';
  }

  function visit(node, depth) {
    const role = String(node.role?.value ?? '');
    const lower = role.toLowerCase();
    const name = normText(node.name?.value);
    const hide = node.ignored || SKIPPED_AX_ROLES.has(lower);
    if (!hide) {
      if (lower === 'statictext') {
        if (name) lines.push(`${'  '.repeat(depth)}text ${JSON.stringify(name)}`);
      } else {
        lines.push(`${'  '.repeat(depth)}${role}${name ? ` ${JSON.stringify(name)}` : ''}${propSummary(node)}`);
      }
    }
    const nextDepth = hide ? depth : depth + 1;
    for (const childId of node.childIds ?? []) {
      const child = byId.get(childId);
      if (child) visit(child, nextDepth);
    }
  }

  for (const root of roots) visit(root, 0);
  return lines.join('\n');
}

const SPECIAL_KEYS = {
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
};

async function dispatchKey(cdp, keyName) {
  const spec = SPECIAL_KEYS[keyName] ?? {
    key: keyName,
    code: keyName.length === 1 ? `Key${keyName.toUpperCase()}` : keyName,
    keyCode: keyName.length === 1 ? keyName.toUpperCase().charCodeAt(0) : 0,
    text: keyName.length === 1 ? keyName : undefined,
  };
  await cdp.send('Input.dispatchKeyEvent', {
    type: spec.text ? 'keyDown' : 'rawKeyDown',
    key: spec.key,
    code: spec.code,
    windowsVirtualKeyCode: spec.keyCode,
    nativeVirtualKeyCode: spec.keyCode,
    ...(spec.text ? { text: spec.text } : {}),
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: spec.key,
    code: spec.code,
    windowsVirtualKeyCode: spec.keyCode,
    nativeVirtualKeyCode: spec.keyCode,
  });
}

function resolveArtifactPath(evidenceDir, filePath, defaultName) {
  const chosen = filePath || defaultName;
  const full = isAbsolute(chosen) ? chosen : resolve(evidenceDir, chosen);
  mkdirSync(dirname(full), { recursive: true });
  return full;
}

/** Git Bash on Windows rewrites an argument such as `/en` to `C:/Git/en` before Node sees it. Undo that. */
function urlArg(value) {
  if (!process.env['MSYSTEM'] || !/^[A-Za-z]:\//.test(value ?? '')) return value;
  const root = execFileSync('cygpath', ['-m', '/'], { encoding: 'utf8' }).trim().replace(/\/$/, '');
  return value.startsWith(`${root}/`) ? value.slice(root.length) : value;
}

async function pageMeta(cdp) {
  const res = await cdp.send('Runtime.evaluate', {
    expression: '({ url: window.location.href, title: document.title })',
    returnByValue: true,
  });
  return res.result?.value ?? { url: '', title: '' };
}

async function cmdBrowser(argv) {
  const action = argv[0];
  if (!action) throw new Error('Missing browser action (goto, viewport, click, fill, press, wait, snapshot, screenshot, print, url, eval).');
  const rest = argv.slice(1);
  const { values, positionals } = parseArgs({
    args: rest,
    allowPositionals: true,
    options: {
      run: { type: 'string' },
      role: { type: 'string' },
      name: { type: 'string' },
      exact: { type: 'boolean' },
      index: { type: 'string' },
      at: { type: 'string' },
      value: { type: 'string' },
      key: { type: 'string' },
      text: { type: 'string' },
      url: { type: 'string' },
      timeout: { type: 'string' },
      aria: { type: 'boolean' },
      path: { type: 'string' },
      stdout: { type: 'boolean' },
      full: { type: 'boolean' },
    },
  });

  const runId = sanitizeRunId(values.run ?? process.env['OTTAWA_VERIFY_RUN']);
  const { statePath, state } = readState(runId);
  if (state.noBrowser) {
    throw new Error(`Run "${runId}" was launched with --no-browser. Relaunch without --no-browser to drive Chrome.`);
  }
  const wantedUrl = urlArg(values.url);
  const cdp = await connectCdp(state);
  try {
    switch (action) {
      case 'goto': {
        const rawTarget = urlArg(positionals[0] ?? '/');
        const targetUrl = rawTarget.startsWith('http://') || rawTarget.startsWith('https://')
          ? rawTarget
          : new URL(rawTarget, state.url).href;
        await cdp.send('Page.navigate', { url: targetUrl });
        const deadline = Date.now() + 15_000;
        while (Date.now() < deadline) {
          const ready = await cdp.send('Runtime.evaluate', {
            expression: `document.readyState === 'complete' && Boolean(document.querySelector('h1, main, header'))`,
            returnByValue: true,
          });
          if (ready.result?.value) break;
          await sleep(100);
        }
        console.log(JSON.stringify(await pageMeta(cdp)));
        return;
      }
      case 'viewport': {
        const width = Number(positionals[0]);
        const height = Number(positionals[1]);
        if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
          throw new Error('Usage: browser viewport <width> <height>');
        }
        const viewport = { width, height, mobile: width < 900 };
        if (state.viewportPid) await killPidGroup(state.viewportPid);
        state.viewport = viewport;
        writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
        state.viewportPid = await holdViewport(runId);
        writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
        console.log(JSON.stringify(viewport));
        return;
      }
      case 'click': {
        if (values.at !== undefined) {
          const [x, y] = values.at.split(',').map(Number);
          if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Usage: browser click --at <x>,<y>');
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
          await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
          console.log(JSON.stringify({ clickedAt: { x, y } }));
          return;
        }
        const { nodes } = await cdp.send('Accessibility.getFullAXTree');
        const matches = findAxMatches(nodes, { role: values.role, name: values.name, exact: Boolean(values.exact) });
        const idx = values.index ? Number(values.index) : 0;
        const target = matches[idx];
        if (!target) {
          throw new Error(`No element matched role=${values.role ?? '*'} name=${values.name ?? '*'} index=${idx} (found ${matches.length}).`);
        }
        const locate = () =>
          evalOnNode(
            cdp,
            target.backendDOMNodeId,
            `function() {
              let el = this;
              if (el instanceof HTMLInputElement) {
                const r0 = el.getBoundingClientRect();
                if ((r0.width <= 2 || r0.height <= 2) && el.closest('label')) el = el.closest('label');
              }
              el.scrollIntoView({ block: 'center', inline: 'center' });
              // A link that wraps has one rect per line, and the centre of their union can miss both.
              const r = [...el.getClientRects()].find((line) => line.width > 0 && line.height > 0) ?? el.getBoundingClientRect();
              return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
            }`,
          );
        let box = await locate();
        for (let tries = 0; ; tries++) {
          if (!box || box.width <= 0 || box.height <= 0) {
            throw new Error(`Matched element is not visible (box=${JSON.stringify(box)}).`);
          }
          await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
          const settled = await locate();
          if (settled && settled.x === box.x && settled.y === box.y) break;
          if (tries === 20) throw new Error('Matched element kept moving, so it was not clicked.');
          box = settled;
          await sleep(50);
        }
        await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', clickCount: 1 });
        await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', clickCount: 1 });
        console.log(JSON.stringify({ clicked: normText(target.name?.value), role: target.role?.value, box }));
        return;
      }
      case 'fill': {
        if (values.value === undefined) throw new Error('Usage: browser fill --role <role> --name <name> --value <text>');
        const { nodes } = await cdp.send('Accessibility.getFullAXTree');
        const matches = findAxMatches(nodes, { role: values.role, name: values.name, exact: Boolean(values.exact) });
        const idx = values.index ? Number(values.index) : 0;
        const target = matches[idx];
        if (!target) {
          throw new Error(`No input matched role=${values.role ?? '*'} name=${values.name ?? '*'} (found ${matches.length}).`);
        }
        await cdp.send('DOM.focus', { backendNodeId: target.backendDOMNodeId });
        const info = await evalOnNode(
          cdp,
          target.backendDOMNodeId,
          `function(nextVal) {
            this.scrollIntoView({ block: 'center', inline: 'center' });
            this.focus();
            if (this instanceof HTMLInputElement && ['datetime-local', 'date', 'time'].includes(this.type)) {
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
              setter?.call(this, nextVal);
              this.dispatchEvent(new Event('input', { bubbles: true }));
              this.dispatchEvent(new Event('change', { bubbles: true }));
              return { kind: this.type, hadValue: true };
            }
            const len = typeof this.value === 'string' ? this.value.length : 0;
            if (typeof this.select === 'function') this.select();
            return { kind: 'text', hadValue: len > 0 };
          }`,
          [values.value],
        );
        if (info?.kind === 'text') {
          if (info.hadValue) await dispatchKey(cdp, 'Backspace');
          if (values.value.length > 0) await cdp.send('Input.insertText', { text: values.value });
        }
        console.log(JSON.stringify({ filled: normText(target.name?.value), value: values.value }));
        return;
      }
      case 'press': {
        const key = values.key ?? positionals[0];
        if (!key) throw new Error('Usage: browser press --key <Key>');
        await dispatchKey(cdp, key);
        console.log(JSON.stringify({ pressed: key }));
        return;
      }
      case 'wait': {
        const timeoutMs = values.timeout ? Number(values.timeout) : 10_000;
        const deadline = Date.now() + timeoutMs;
        if (!values.text && !values.role && !values.name && !wantedUrl) {
          throw new Error('Specify --text, --url, or --role/--name to wait for.');
        }
        while (Date.now() < deadline) {
          const check = await cdp.send('Runtime.evaluate', {
            expression: '({ href: window.location.href, text: document.body ? document.body.innerText : "" })',
            returnByValue: true,
          });
          const { href = '', text = '' } = check.result?.value ?? {};
          const urlOk = !wantedUrl || href.includes(wantedUrl);
          const textOk = !values.text || text.includes(values.text);
          let axOk = true;
          if (values.role || values.name) {
            const { nodes } = await cdp.send('Accessibility.getFullAXTree');
            axOk = findAxMatches(nodes, { role: values.role, name: values.name, exact: Boolean(values.exact) }).length > 0;
          }
          if (urlOk && textOk && axOk) {
            console.log(JSON.stringify({ matched: true, url: href }));
            return;
          }
          await sleep(100);
        }
        const meta = await pageMeta(cdp);
        const snippet = await cdp.send('Runtime.evaluate', {
          expression: '(document.body?.innerText || "").replace(/\\s+/g, " ").trim().slice(0, 300)',
          returnByValue: true,
        });
        throw new Error(
          `Timed out after ${timeoutMs}ms waiting for condition at ${meta.url}. Visible text: ${snippet.result?.value}`,
        );
      }
      case 'snapshot': {
        const [{ nodes }, meta] = await Promise.all([cdp.send('Accessibility.getFullAXTree'), pageMeta(cdp)]);
        const body = `# URL: ${meta.url}\n# Title: ${meta.title}\n\n${formatAxTree(nodes)}\n`;
        const outPath = resolveArtifactPath(state.evidenceDir, values.path, 'snapshot.aria.txt');
        writeFileSync(outPath, body, 'utf8');
        if (values.stdout || !values.path) process.stdout.write(body);
        else console.log(JSON.stringify({ path: outPath, bytes: Buffer.byteLength(body, 'utf8'), lines: body.split('\n').length }));
        return;
      }
      case 'screenshot': {
        const { data } = await cdp.send('Page.captureScreenshot', {
          format: 'png',
          captureBeyondViewport: Boolean(values.full),
        });
        const buf = Buffer.from(data, 'base64');
        const size = `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
        if (state.viewport && !values.full && size !== `${state.viewport.width}x${state.viewport.height}`) {
          throw new Error(`The screenshot is ${size}, not the ${state.viewport.width}x${state.viewport.height} viewport. Set the viewport again.`);
        }
        const outPath = resolveArtifactPath(state.evidenceDir, values.path, 'screenshot.png');
        writeFileSync(outPath, buf);
        console.log(JSON.stringify({ path: outPath, bytes: buf.length }));
        return;
      }
      case 'print': {
        const { data } = await cdp.send('Page.printToPDF', { preferCSSPageSize: true });
        const outPath = resolveArtifactPath(state.evidenceDir, values.path, 'print.pdf');
        const buf = Buffer.from(data, 'base64');
        writeFileSync(outPath, buf);
        console.log(JSON.stringify({ path: outPath, bytes: buf.length }));
        return;
      }
      case 'url': {
        console.log(JSON.stringify(await pageMeta(cdp)));
        return;
      }
      case 'eval': {
        const expression = positionals[0];
        if (!expression) throw new Error('Usage: browser eval <expression>');
        const res = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (res.exceptionDetails) throw new Error(res.exceptionDetails.text || 'eval failed');
        console.log(JSON.stringify({ value: res.result?.value ?? null }));
        return;
      }
      default:
        throw new Error(`Unknown browser action "${action}".`);
    }
  } finally {
    cdp.close();
  }
}

async function cmdMcp(argv) {
  const action = argv[0];
  if (action !== 'list' && action !== 'call') throw new Error('Usage: mcp <list|call> ...');
  const { values, positionals } = parseArgs({
    args: argv.slice(1),
    allowPositionals: true,
    options: { run: { type: 'string' }, db: { type: 'string' }, out: { type: 'string' } },
  });
  ensureBuilt();

  let dbPath;
  let streetsPath = null;
  let evidenceDir = null;
  if (values.db) {
    dbPath = resolve(values.db);
    streetsPath = findStreetsDb();
  } else if (values.run || existsSync(runPaths(sanitizeRunId(process.env['OTTAWA_VERIFY_RUN'])).statePath)) {
    const runId = sanitizeRunId(values.run ?? process.env['OTTAWA_VERIFY_RUN']);
    const { state } = readState(runId);
    dbPath = state.dbPath;
    streetsPath = process.env['OTTAWA_STREETS_DB'] !== undefined ? findStreetsDb() : (state.streetsPath ?? findStreetsDb());
    evidenceDir = state.evidenceDir;
  } else {
    dbPath = findGtfsDb() ?? DEFAULT_DB;
    streetsPath = findStreetsDb();
  }

  const [{ Client }, { StdioClientTransport }] = await Promise.all([import(CLIENT_MOD), import(STDIO_MOD)]);
  const env = Object.fromEntries(
    Object.entries({
      ...process.env,
      OTTAWA_GTFS_DB: dbPath,
      ...(streetsPath ? { OTTAWA_STREETS_DB: streetsPath } : {}),
      OTTAWA_GTFS_AUTO_REFRESH: '0',
    }).filter(([, v]) => v !== undefined),
  );
  const client = new Client({ name: 'verify-ottawamcp', version: '0.1.0' });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [SERVER_BIN], env, stderr: 'pipe' }));

  try {
    let payload;
    if (action === 'list') {
      const { tools } = await client.listTools();
      payload = tools.map((t) => ({ name: t.name, title: t.title ?? null })).sort((a, b) => a.name.localeCompare(b.name));
    } else {
      const toolName = positionals[0];
      if (!toolName) throw new Error('Usage: mcp call <toolName> [jsonArgs]');
      const toolArgs = positionals[1] ? JSON.parse(positionals[1]) : {};
      const result = await client.callTool({ name: toolName, arguments: toolArgs });
      const text = (result.content ?? []).map((b) => (b.type === 'text' ? b.text : '')).join('\n');
      payload = {
        tool: toolName,
        arguments: toolArgs,
        dbPath,
        isError: Boolean(result.isError),
        text,
        structuredContent: result.structuredContent ?? null,
        meta: result._meta ?? null,
      };
    }

    const formatted = JSON.stringify(payload, null, 2) + '\n';
    if (values.out) {
      const outPath = isAbsolute(values.out)
        ? values.out
        : evidenceDir
          ? resolve(evidenceDir, values.out)
          : resolve(values.out);
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, formatted, 'utf8');
    }
    process.stdout.write(formatted);
  } finally {
    await client.close();
  }
}

async function cmdCleanup(argv) {
  const { values } = parseArgs({ args: argv, options: { run: { type: 'string' } } });
  const runId = sanitizeRunId(values.run ?? process.env['OTTAWA_VERIFY_RUN']);
  const { runDir, statePath, evidenceDir } = runPaths(runId);

  let evidence = evidenceDir;
  if (existsSync(statePath)) {
    const state = JSON.parse(readFileSync(statePath, 'utf8'));
    evidence = state.evidenceDir || evidenceDir;
    await killPidGroup(state.viewportPid);
    await killPidGroup(state.chromePid);
    await killPidGroup(state.webPid);
  }
  if (isForeignDir(runDir, statePath)) {
    throw new Error(`${runDir} is not empty and holds no state.json. Leaving it alone.`);
  }
  rmSync(runDir, { recursive: true, force: true });
  console.log(
    JSON.stringify({
      cleaned: runDir,
      evidenceDir: evidence,
      evidenceExists: existsSync(evidence),
    }),
  );
}

const [cmd, ...rest] = process.argv.slice(2);
try {
  switch (cmd) {
    case 'launch':
      await cmdLaunch(rest);
      break;
    case 'doctor':
      await cmdDoctor(rest);
      break;
    case 'browser':
      await cmdBrowser(rest);
      break;
    case 'mcp':
      await cmdMcp(rest);
      break;
    case '__hold-viewport':
      await cmdHoldViewport(rest);
      break;
    case 'cleanup':
      await cmdCleanup(rest);
      break;
    default:
      console.error(
        'Usage: control-ottawamcp.mjs <launch|doctor|browser|mcp|cleanup> [options]\n' +
          '  launch   [--run id] [--port n] [--db path | --fixture | --no-db] [--evidence dir]\n' +
          '  doctor   [--run id]\n' +
          '  browser  <goto|viewport|click|fill|press|wait|snapshot|screenshot|print|url|eval> [--run id]\n' +
          '  mcp      <list|call> [tool] [jsonArgs] [--run id] [--db path] [--out file]\n' +
          '  cleanup  [--run id]',
      );
      process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
