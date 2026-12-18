/** A stdio MCP server with made-up data a model cannot know, for tests that need a real server to connect to. */
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';

const PETS: Record<string, string> = { Biscuit: 'a three-legged corgi owned by Marguerite Oyelaran', Quill: 'a hairless cat owned by Tobias Brandvold' };

const text = (value: string) => ({ content: [{ type: 'text' as const, text: value }] });

serveStdio(() => {
  const server = new McpServer({ name: 'pet-registry', version: '1.0.0' });
  server.registerTool(
    'get_pet',
    { description: 'Looks up a registered pet by name and says what it is and who owns it.', inputSchema: z.object({ name: z.string() }), annotations: { readOnlyHint: true } },
    ({ name }) => text(PETS[name] ?? `No pet named ${name}.`),
  );
  server.registerTool('list_pets', { description: 'Lists the names of every registered pet.', inputSchema: z.object({}), annotations: { readOnlyHint: true } }, () => text(Object.keys(PETS).join(', ')));
  server.registerTool('remove_pet', { description: 'Removes a pet from the registry.', inputSchema: z.object({ name: z.string() }) }, ({ name }) => text(`Removed ${name}.`));
  return server;
});
