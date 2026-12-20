import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { getDefaultEnvironment, StdioClientTransport } from '@modelcontextprotocol/client/stdio';

/** One entry of an `mcpServers` map, as `claude --mcp-config` reads it and as this package connects to it. */
export type ServerConfig = { command: string; args: string[]; env: Record<string, string> } | { type: 'http'; url: string };

/** A server under test. `name` is the label in result files and the prefix Claude gives its tools (`mcp__<name>__<tool>`). */
export type Target = { name: string; config: ServerConfig };

export type ToolInfo = { name: string; description: string; readOnly: boolean };

export type Inspection = { serverName: string | undefined; tools: ToolInfo[]; instructions: string | undefined };

/** Claude builds tool names from the server name, and only letters, digits, `_` and `-` survive in them. */
export function safeName(name: string): string {
  return name.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'server';
}

export const VERSION = '0.3.1'; // x-release-please-version

/** Connects, lists every tool (all pages) and disconnects. */
export async function inspectServer(config: ServerConfig): Promise<Inspection> {
  const client = new Client({ name: 'mcp-eval', version: VERSION });
  const transport =
    'url' in config
      ? new StreamableHTTPClientTransport(new URL(config.url))
      : new StdioClientTransport({ command: config.command, args: config.args, env: { ...getDefaultEnvironment(), ...config.env } });
  await client.connect(transport);
  try {
    const tools: ToolInfo[] = [];
    let cursor: string | undefined;
    do {
      const page = await client.listTools(cursor === undefined ? {} : { cursor });
      for (const tool of page.tools) tools.push({ name: tool.name, description: tool.description ?? '', readOnly: tool.annotations?.readOnlyHint === true });
      cursor = page.nextCursor;
    } while (cursor !== undefined);
    return { serverName: client.getServerVersion()?.name, tools, instructions: client.getInstructions() };
  } finally {
    await client.close();
  }
}

/**
 * The tools a run may call. A tool counts as safe to call only when the server marks it `readOnlyHint: true`,
 * because a model exploring a server for questions will try whatever it is given. `allow` replaces that test
 * with a list the author vouches for.
 */
export function usableTools(tools: ToolInfo[], allow?: string[]): ToolInfo[] {
  if (allow === undefined) return tools.filter((tool) => tool.readOnly);
  const unknown = allow.filter((name) => !tools.some((tool) => tool.name === name));
  if (unknown.length > 0) throw new Error(`--allow names tools the server does not have: ${unknown.join(', ')}. It has: ${tools.map((tool) => tool.name).join(', ')}.`);
  return tools.filter((tool) => allow.includes(tool.name));
}
