/**
 * Measures how often an agency's VehiclePositions feed really changes, so the live-feed cache TTL can follow data
 * rather than a guess.
 *
 *   node scripts/measure-feed-cadence.ts --agency oc --minutes 10 --interval 5
 *   node scripts/measure-feed-cadence.ts --agency sto --minutes 10 --interval 10
 *
 * Keys come from the same places the server reads: OC_TRANSPO_API_KEY, STO_PUBLIC_KEY and STO_PRIVATE_KEY in the
 * environment, else packages/server/data/*.env. Pick an interval that respects the agency's rate limit (STO allows
 * 120 requests per 10 minutes). The script stops early on HTTP 429.
 */
import { parseArgs } from 'node:util';
import { ocTranspoApiKey, stoApiKeys } from '../packages/server/src/live/api-key.ts';
import { stoRequestUrl } from '../packages/server/src/live/sto-feed.ts';
import { readVehicles } from '../packages/server/src/live/vehicles.ts';

const { values } = parseArgs({
  options: {
    agency: { type: 'string', default: 'oc' },
    minutes: { type: 'string', default: '10' },
    interval: { type: 'string', default: '5' },
  },
});
const agency = values.agency;
const durationMs = Number(values.minutes) * 60_000;
const intervalMs = Number(values.interval) * 1000;
if (agency !== 'oc' && agency !== 'sto') throw new Error('--agency must be oc or sto');
if (!(durationMs > 0) || !(intervalMs >= 1000)) throw new Error('--minutes must be positive and --interval at least 1 second');

type Fetched = { readonly bytes: Uint8Array; readonly headers: Headers };

async function fetchOnce(): Promise<Fetched> {
  if (agency === 'oc') {
    const key = ocTranspoApiKey();
    if (!key) throw new Error('No OC_TRANSPO_API_KEY found in the environment or packages/server/data/oc-transpo.env.');
    // Same request as fetchLive in live-feed.ts, kept here so the response headers can be read.
    const response = await fetch('https://nextrip-public-api.azure-api.net/octranspo/gtfs-rt-vp/beta/v1/VehiclePositions?format=protobuf', {
      headers: { 'Ocp-Apim-Subscription-Key': key },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { bytes: new Uint8Array(await response.arrayBuffer()), headers: response.headers };
  }
  const keys = stoApiKeys();
  if (!keys) throw new Error('No STO_PUBLIC_KEY / STO_PRIVATE_KEY found in the environment or packages/server/data/sto.env.');
  const response = await fetch(stoRequestUrl('vehicule', keys.publicKey, keys.privateKey, new Date()), { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return { bytes: new Uint8Array(await response.arrayBuffer()), headers: response.headers };
}

const feedChanges: number[] = [];
const feedGaps: number[] = [];
const busGaps: number[] = [];
const feedLatency: number[] = [];
const busAge: number[] = [];
const lastSeen = new Map<string, number>();
const rateHeaders = new Map<string, string>();
let lastFeedAt = 0;
let requests = 0;
let failures = 0;
let stoppedFor = '';
const started = Date.now();

while (Date.now() - started < durationMs) {
  const tickStart = Date.now();
  try {
    const { bytes, headers } = await fetchOnce();
    requests += 1;
    for (const [name, value] of headers) {
      if (/ratelimit|rate-limit|retry-after|remaining|quota/i.test(name)) rateHeaders.set(name, value);
    }
    const now = Date.now() / 1000;
    const feed = readVehicles(bytes);
    feedLatency.push(now - feed.at);
    if (feed.at !== lastFeedAt) {
      if (lastFeedAt) feedGaps.push(feed.at - lastFeedAt);
      feedChanges.push(feed.at);
      lastFeedAt = feed.at;
    }
    for (const bus of feed.buses) {
      busAge.push(now - bus.seenAt);
      const key = bus.number || bus.trip.id;
      const previous = lastSeen.get(key);
      if (previous !== undefined && bus.seenAt > previous) busGaps.push(bus.seenAt - previous);
      if (previous === undefined || bus.seenAt > previous) lastSeen.set(key, bus.seenAt);
    }
  } catch (error) {
    failures += 1;
    const message = error instanceof Error ? error.message : String(error);
    console.error(`request failed: ${message}`);
    if (message === 'HTTP 429') {
      stoppedFor = 'rate limited (HTTP 429)';
      break;
    }
  }
  const wait = intervalMs - (Date.now() - tickStart);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
}

function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}
function line(label: string, values: readonly number[]): string {
  const f = (n: number) => (Number.isNaN(n) ? 'n/a' : `${n.toFixed(1)}s`);
  return `${label.padEnd(44)} n=${String(values.length).padStart(5)}  min ${f(percentile(values, 0))}  median ${f(percentile(values, 0.5))}  p90 ${f(percentile(values, 0.9))}  max ${f(Math.max(...values))}`;
}

console.log(`\n${agency === 'oc' ? 'OC Transpo' : 'STO'} VehiclePositions, ${requests} requests (${failures} failed) over ${((Date.now() - started) / 60_000).toFixed(1)} min, polled every ${values.interval}s${stoppedFor ? `, stopped: ${stoppedFor}` : ''}`);
console.log(`distinct feed timestamps seen: ${feedChanges.length}, buses tracked: ${lastSeen.size}`);
console.log(line('gap between feed timestamp changes', feedGaps));
console.log(line('gap between one bus\u2019s GPS timestamps', busGaps));
console.log(line('age of feed when fetched (now - header ts)', feedLatency));
console.log(line('age of each bus position when fetched', busAge));
console.log(rateHeaders.size > 0 ? `rate-limit headers: ${JSON.stringify(Object.fromEntries(rateHeaders))}` : 'no rate-limit headers were sent');
