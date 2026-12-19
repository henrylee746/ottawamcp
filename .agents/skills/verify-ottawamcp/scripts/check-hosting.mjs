#!/usr/bin/env node
// check-hosting.mjs <run url>: MCP over HTTP at /mcp, then the per-visitor limit. Launch the run with OTTAWA_CLIENT_IP_HEADER=x-test-ip.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const REPO_ROOT = join(import.meta.dirname, '../../../..');
const base = process.argv[2];
if (!base) throw new Error('Usage: check-hosting.mjs <run url>');
const localClient = join(REPO_ROOT, 'packages/server/node_modules/@modelcontextprotocol/client/dist/index.mjs');
const clientPath = existsSync(localClient)
  ? localClient
  : join(REPO_ROOT, 'node_modules/@modelcontextprotocol/client/dist/index.mjs');
const { Client, StreamableHTTPClientTransport } = await import(pathToFileURL(clientPath).href);
const out = (k, v) => console.log(k.padEnd(28), typeof v === 'string' ? v : JSON.stringify(v));
const client = new Client({ name: 'check', version: '1' });
await client.connect(new StreamableHTTPClientTransport(new URL('/mcp', base), { requestInit: { headers: { 'x-test-ip': 'mcp-client' } } }));
out('mcp tools', (await client.listTools()).tools.map((t) => t.name));
const stop = await client.callTool({ name: 'find_stop', arguments: { query: '3009', limit: 1 } });
out('mcp find_stop', stop.content[0].text.slice(0, 80));
const plan = await client.callTool({ name: 'commute_advice', arguments: { from: { stop_code: '3011' }, to: { stop_code: '3009' }, limit: 1 } });
out('mcp commute_advice', `${plan.isError ? 'ERROR ' : ''}${plan.content[0].text.slice(0, 110).replace(/\n/g, ' | ')}`);
await client.close();
const post = (path, ip, body) => fetch(new URL(path, base), { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-test-ip': ip }, body: JSON.stringify(body) });
const tool = { tool: 'find_stop', arguments: { query: '3009', limit: 1 } };
const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
const statuses = (await Promise.all(Array.from({ length: 160 }, () => post('/mcp', 'busy', ping)))).map((r) => r.status);
const refused = statuses.filter((s) => s === 429).length;
out('one visitor, 160 at once', `${refused} refused; ${statuses.length - refused} allowed`);
if (!refused) throw new Error('160 requests at once from one visitor got no 429');
const api = await post('/api/tools', 'busy', tool);
out('api over limit', `${api.status} retry-after=${api.headers.get('retry-after')} ${JSON.stringify(await api.json())}`);
const mcp = await post('/mcp', 'busy', ping);
out('mcp over limit', `${mcp.status} retry-after=${mcp.headers.get('retry-after')}`);
const status = await fetch(new URL('/api/status', base), { headers: { 'x-test-ip': 'busy' } });
out('status over limit', `${status.status} retry-after=${status.headers.get('retry-after')} ${status.status === 429 ? JSON.stringify(await status.json()) : ''}`);
if (status.status !== 429) throw new Error('GET /api/status was not limited for the visitor who filled the bucket');
out('another visitor', `${(await post('/api/tools', 'other', tool)).status} ${(await post('/mcp', 'other', ping)).status}`);
out('no visitor header', (await fetch(new URL('/api/tools', base), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(tool) })).status);
