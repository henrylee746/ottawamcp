import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, request, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { refuseBodies } from '../src/refuse-bodies.ts';

const emit = Server.prototype.emit;
let server: Server;
let reached: string[];

before(async () => {
  refuseBodies();
  server = createServer((incoming, response) => {
    reached.push(`${incoming.method} ${incoming.url}`);
    incoming.resume();
    incoming.on('end', () => response.end('ok'));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
});

after(() => {
  Server.prototype.emit = emit;
  server.close();
});

async function send(method: string, path: string, body?: string, framing: 'chunked' | 'length' = 'chunked') {
  reached = [];
  const sent = request({ port: (server.address() as AddressInfo).port, host: '127.0.0.1', method, path, agent: false });
  if (body !== undefined && framing === 'length') sent.setHeader('content-length', Buffer.byteLength(body));
  if (body !== undefined) sent.write(body);
  sent.end();
  const [response] = await once(sent, 'response');
  response.resume();
  return { status: response.statusCode, connection: response.headers.connection, reached: reached.length };
}

test('a body sent to a page is refused before the app sees it, and the connection is closed', async () => {
  for (const [method, path] of [['POST', '/en'], ['PUT', '/fr/routes'], ['POST', '/api/health'], ['POST', '/api/toolsx'], ['POST', '/mcpx']] as const) {
    for (const framing of ['chunked', 'length'] as const) {
      assert.deepEqual(await send(method, path, 'a', framing), { status: 413, connection: 'close', reached: 0 }, `${method} ${path} ${framing}`);
    }
  }
});

test('the routes that read a body still get it', async () => {
  for (const path of ['/api/tools', '/api/bug-report', '/mcp', '/mcp?x=1', '/mcp/']) {
    assert.equal((await send('POST', path, '{}')).status, 200, path);
  }
});

test('a request without a body is answered as before', async () => {
  assert.equal((await send('GET', '/en')).status, 200);
  assert.equal((await send('POST', '/en')).status, 200);
});
