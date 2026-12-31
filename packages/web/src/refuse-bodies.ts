import { type IncomingMessage, Server, type ServerResponse } from 'node:http';

/** The routes that read a request body. Each limits its own. */
const READS_A_BODY = /^\/(?:api\/tools|api\/bug-report|mcp)(?:[/?]|$)/;

function hasBody({ headers }: IncomingMessage): boolean {
  return headers['transfer-encoding'] !== undefined || Number(headers['content-length']) > 0;
}

/**
 * Refuses a body sent anywhere else and closes the connection. Next.js would read all of it first, which
 * raises the server's memory by about 200 MB. A Next.js proxy cannot do this: it keeps up to 10 MB of each body.
 */
export function refuseBodies(): void {
  const emit = Server.prototype.emit;
  Server.prototype.emit = function (this: Server, event: string | symbol, ...args: unknown[]): boolean {
    if (event === 'request') {
      const [request, response] = args as [IncomingMessage, ServerResponse];
      if (hasBody(request) && !READS_A_BODY.test(request.url ?? '')) {
        response.writeHead(413, { connection: 'close' }).end();
        return true;
      }
    }
    return Reflect.apply(emit, this, [event, ...args]) as boolean;
  } as typeof emit;
}
