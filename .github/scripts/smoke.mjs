#!/usr/bin/env node
// Checks the live site after a deploy. See docs/auto-merge.md.
//
//   node .github/scripts/smoke.mjs [--url https://ottawa-trip-planner.fly.dev] [--attempts 6] [--delay 20] [--force-fail]
//
// Prints one JSON line, { ok, failures, warnings }, and exits 1 when a check failed. Only the site's own answers fail
// the test. A stale OC Transpo feed is a warning, because an agency outage is not a bad deploy.

import { fileURLToPath } from 'node:url';

export const SITE = 'https://ottawa-trip-planner.fly.dev';
const FEEDS = ['liveTrips', 'liveBuses', 'alerts'];

/** Reads the JSON-RPC message from a streamable HTTP reply, which is a JSON body or a server-sent event. */
export function parseMcpReply(contentType, text) {
  if (!contentType?.includes('text/event-stream')) return JSON.parse(text);
  const data = text
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim());
  if (data.length === 0) throw new Error('the event stream had no data line');
  return JSON.parse(data[data.length - 1]);
}

export async function checkStatus(site, fetchImpl, warnings) {
  const response = await fetchImpl(`${site}/api/status`, { signal: AbortSignal.timeout(20_000) });
  if (response.status !== 200) return `GET /api/status answered ${response.status}`;
  let body;
  try {
    body = await response.json();
  } catch {
    return 'GET /api/status did not return JSON';
  }
  if (typeof body?.timetable?.status !== 'string') return 'GET /api/status has no timetable status';
  if (body.timetable.status !== 'current') warnings.push(`timetable is ${body.timetable.status}`);
  for (const feed of FEEDS) {
    if (body[feed]?.status !== 'ok') warnings.push(`${feed} is ${body[feed]?.status ?? 'missing'}`);
  }
  return null;
}

export async function checkMcp(site, fetchImpl) {
  const response = await fetchImpl(`${site}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json,text/event-stream' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: { name: 'find_stop', arguments: { query: 'Rideau' } },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (response.status !== 200) return `POST /mcp answered ${response.status}`;
  let message;
  try {
    message = parseMcpReply(response.headers.get('content-type'), await response.text());
  } catch (error) {
    return `POST /mcp reply was not a JSON-RPC message: ${error.message}`;
  }
  if (message.error) return `find_stop returned a JSON-RPC error: ${message.error.message}`;
  if (message.result?.isError) return 'find_stop returned a tool error';
  const stops = message.result?.structuredContent?.stops;
  if (!Array.isArray(stops) || stops.length === 0) return 'find_stop for "Rideau" returned no stops';
  if (!stops.some((stop) => /rideau/i.test(stop.name ?? ''))) return 'find_stop for "Rideau" returned no stop named Rideau';
  return null;
}

/** Retries, because the new machine may still be settling. Fails only if the last attempt fails. */
export async function runSmoke({
  site = SITE,
  fetchImpl = fetch,
  attempts = 6,
  delaySeconds = 20,
  forceFail = false,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  let failures = [];
  let warnings = [];
  for (let attempt = 1; attempt <= attempts; attempt++) {
    failures = [];
    warnings = [];
    for (const check of [checkStatus, checkMcp]) {
      try {
        const failure = await check(site, fetchImpl, warnings);
        if (failure) failures.push(failure);
      } catch (error) {
        failures.push(`${check.name} threw: ${error.message}`);
      }
    }
    if (failures.length === 0 || attempt === attempts) break;
    console.error(`attempt ${attempt} failed (${failures.join('; ')}), retrying in ${delaySeconds}s`);
    await sleep(delaySeconds * 1000);
  }
  if (forceFail) failures.push('forced failure (--force-fail)');
  return { ok: failures.length === 0, failures, warnings };
}

async function main(argv) {
  const flag = (name, fallback) => {
    const index = argv.indexOf(name);
    return index === -1 ? fallback : argv[index + 1];
  };
  const result = await runSmoke({
    site: flag('--url', SITE),
    attempts: Number(flag('--attempts', 6)),
    delaySeconds: Number(flag('--delay', 20)),
    forceFail: argv.includes('--force-fail'),
  });
  console.log(JSON.stringify(result));
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main(process.argv.slice(2));
