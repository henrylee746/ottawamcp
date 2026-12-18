import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { type ToolContract, renderContracts } from './contracts.ts';
import { createServerFactory } from './server.ts';
import { createTrafficFeeds, fetchJson } from './traffic/feeds.ts';

/** Lists the tools of a server that has no data, which is enough to read their definitions. */
export async function listToolContracts(): Promise<ToolContract[]> {
  const [clientEnd, serverEnd] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'contracts', version: '0.0.0' });
  await createServerFactory({ dbPath: '/nonexistent/gtfs.sqlite', traffic: createTrafficFeeds(fetchJson) })().connect(serverEnd);
  await client.connect(clientEnd);
  const { tools } = await client.listTools();
  await client.close();
  return tools;
}

export const CONTRACTS_PATH = join(import.meta.dirname, '..', '..', '..', 'contracts.md');

if (import.meta.main) {
  writeFileSync(CONTRACTS_PATH, renderContracts(await listToolContracts()));
  console.error(`Wrote ${CONTRACTS_PATH}`);
}
