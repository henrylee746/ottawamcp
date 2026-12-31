import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { POST as postBugReport } from '../app/api/bug-report/route.ts';
import { handleToolRequest, MAX_TOOL_REQUEST_BYTES } from '../src/tools/handle.ts';
import { readBody } from '../src/tools/read-body.ts';

/** A request whose body never ends and gives no length, as a chunked upload does. */
function endless() {
  let sent = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 1024;
      controller.enqueue(new Uint8Array(1024).fill(97));
    },
  });
  const request = new Request('http://localhost/api', { method: 'POST', body, duplex: 'half' } as RequestInit);
  return { request, sent: () => sent };
}

const post = (body: string, headers: Record<string, string> = {}) => new Request('http://localhost/api', { method: 'POST', body, headers });

describe('request body limit', () => {
  test('reads a body up to the limit, counted in bytes', async () => {
    assert.equal(await readBody(post('é'.repeat(5)), 10), 'é'.repeat(5));
    assert.equal(await readBody(post('é'.repeat(6)), 10), null);
  });

  test('stops reading a body that gives no length', async () => {
    const { request, sent } = endless();
    assert.equal(await readBody(request, 4096), null);
    assert.ok(sent() <= 8 * 1024, `read ${sent()} bytes`);
  });

  test('refuses a body whose stated length is over the limit', async () => {
    assert.equal(await readBody(post('small', { 'content-length': '11' }), 10), null);
  });

  test('the tool route answers 413', async () => {
    const tools = () => assert.fail('no tool may run');
    const response = await handleToolRequest(post('a'.repeat(MAX_TOOL_REQUEST_BYTES + 1)), tools);
    assert.equal(response.status, 413);
    assert.equal((await handleToolRequest(endless().request, tools)).status, 413);
  });

  test('the bug report route answers 413 to a body that gives no length', async () => {
    assert.equal((await postBugReport(endless().request)).status, 413);
  });
});
