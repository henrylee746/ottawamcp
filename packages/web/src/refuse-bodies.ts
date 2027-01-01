import { type IncomingMessage, Server, type ServerResponse } from 'node:http';

const LIMITS_ITS_OWN_BODY = /^\/(?:api\/tools|api\/bug-report|mcp)(?:[/?]|$)/;

function hasBody({ headers }: IncomingMessage): boolean {
  return headers['transfer-encoding'] !== undefined || Number(headers['content-length']) > 0;
}

/**
 * Next.js reads all of a body sent to a page, which raises the server's memory by about 200 MB.
 * A Next.js proxy cannot prevent that: it keeps up to 10 MB of each body.
 */
export function refuseBodies(): void {
  const emit = Server.prototype.emit;
  Server.prototype.emit = function (this: Server, event: string | symbol, ...args: unknown[]): boolean {
    if (event === 'request') {
      const [request, response] = args as [IncomingMessage, ServerResponse];
      if (hasBody(request) && !LIMITS_ITS_OWN_BODY.test(request.url ?? '')) {
        response.writeHead(413, { connection: 'close' }).end();
        return true;
      }
    }
    return Reflect.apply(emit, this, [event, ...args]) as boolean;
  } as typeof emit;
}
