#!/usr/bin/env node
// Runs a built-app verification pass suitable for CI and local pre-merge checks:
// launches an isolated --fixture run, checks doctor, asserts SSR HTML and redirects on key routes,
// checks API endpoints, and runs check-hosting.mjs against /mcp and the rate limit.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const CONTROL = join(import.meta.dirname, 'control-ottawamcp.mjs');
const CHECK_HOSTING = join(import.meta.dirname, 'check-hosting.mjs');
const RUN_ID = `ci-${process.pid}`;
const ENV = {
  ...process.env,
  OTTAWA_CLIENT_IP_HEADER: 'x-test-ip',
  OC_TRANSPO_API_KEY: '',
};

const HTML_CHECKS = [
  ['/en', ['Plan an Ottawa trip', 'Not affiliated with OC Transpo']],
  ['/fr', ['Planifier un trajet à Ottawa', 'Pas affilié à OC Transpo']],
  [
    '/en/eval',
    [
      'Does the server make AI models better at Ottawa transit?',
      'Models side by side',
      'Claude Sonnet 5.5',
      'gpt-5.6-luna',
      'Without the server',
      'With the server',
      'Accuracy by kind of question',
      'id="model-claude-sonnet-5-5"',
      'id="model-gpt-5-6-luna"',
    ],
  ],
  ['/fr/eval', ['Les modèles côte à côte', 'Sans le serveur', 'Avec le serveur']],
  ['/en/mcp', ['Use ottawamcp with AI tools', 'service_status', 'reliability']],
  ['/en/playground', ['Try the tools', 'Is the data fresh?']],
  ['/en/reliability', ['How often OC Transpo and STO buses run late', 'Recording has only just started on this server']],
  ['/en/departures', ['Stop code']],
  ['/en/routes?route=1', ['Route timetable']],
  ['/en/report', ['Report a bug']],
  ['/fr/report', ['Signaler un bogue']],
];

const REDIRECT_CHECKS = [
  ['/en/departures', '/en/departures?stop=3009'],
  ['/fr/routes', '/fr/routes?route=7'],
];

function runNode(script, args, opts = {}) {
  return execFileSync(process.execPath, [script, ...args], {
    env: ENV,
    encoding: 'utf8',
    ...opts,
  });
}

async function checkHtml(base, path, expected) {
  const res = await fetch(`${base}${path}`, { signal: AbortSignal.timeout(10_000) });
  if (res.status !== 200) throw new Error(`GET ${path} returned HTTP ${res.status}`);
  const html = await res.text();
  for (const needle of expected) {
    if (!html.includes(needle)) {
      throw new Error(`GET ${path} HTML is missing expected text: ${JSON.stringify(needle)}`);
    }
  }
}

async function checkRedirect(base, path, expected) {
  const res = await fetch(`${base}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  if (res.status !== 307) throw new Error(`GET ${path} returned HTTP ${res.status}, expected 307`);
  const location = res.headers.get('location');
  if (!location?.endsWith(expected)) throw new Error(`GET ${path} redirected to ${location}, expected ${expected}`);
}

async function checkApis(base) {
  const healthRes = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(10_000) });
  if (healthRes.status !== 200) throw new Error(`GET /api/health returned HTTP ${healthRes.status}`);
  const health = await healthRes.json();
  if (health?.ok !== true) throw new Error(`GET /api/health returned unexpected body: ${JSON.stringify(health)}`);

  const statusRes = await fetch(`${base}/api/status`, { signal: AbortSignal.timeout(10_000) });
  if (statusRes.status !== 200) throw new Error(`GET /api/status returned HTTP ${statusRes.status}`);
  const status = await statusRes.json();
  for (const key of ['timetable', 'liveAgencies', 'usage', 'reliability', 'disk']) {
    if (!(key in status)) throw new Error(`GET /api/status missing key "${key}"`);
  }

  const badDaily = await fetch(`${base}/api/reliability/daily?date=bad`, { signal: AbortSignal.timeout(10_000) });
  if (badDaily.status !== 400) throw new Error(`GET /api/reliability/daily?date=bad returned HTTP ${badDaily.status}, expected 400`);
}

let launched = false;
try {
  const state = JSON.parse(runNode(CONTROL, ['launch', '--run', RUN_ID, '--fixture', '--no-browser']));
  launched = true;
  runNode(CONTROL, ['doctor', '--run', RUN_ID], { stdio: 'inherit' });

  for (const [path, expected] of HTML_CHECKS) {
    await checkHtml(state.url, path, expected);
    console.log(`ok  GET ${path}`);
  }
  for (const [path, expected] of REDIRECT_CHECKS) {
    await checkRedirect(state.url, path, expected);
    console.log(`ok  GET ${path} redirects`);
  }
  await checkApis(state.url);
  console.log('ok  GET /api/health, /api/status, /api/reliability/daily?date=bad');

  runNode(CHECK_HOSTING, [state.url], { stdio: 'inherit' });
} finally {
  if (launched) {
    runNode(CONTROL, ['cleanup', '--run', RUN_ID], { stdio: 'inherit' });
  }
}
