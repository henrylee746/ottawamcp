import { execFile } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Ask, Reply, ToolCall, ToolResult } from './baseline.ts';
import type { Target, ToolInfo } from './mcp-server.ts';

type ContentBlock = { type: string; id?: string; tool_use_id?: string; name?: string; input?: unknown; content?: string | { type: string; text?: string }[] };

type StreamLine = {
  type: string;
  mcp_servers?: { name: string; status: string }[];
  message?: { content?: ContentBlock[] };
  is_error?: boolean;
  result?: string;
  usage?: { input_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number; output_tokens: number };
};

const blocks = (line: StreamLine, type: string, role: string) => (line.type === role ? (line.message?.content ?? []).filter((block) => block.type === type) : []);

const resultText = (content: ContentBlock['content']) => (typeof content === 'string' ? content : (content ?? []).map((part) => part.text ?? '').join('\n'));

/** Reads `claude -p --output-format stream-json`: the tool calls the model made, what they returned, and its final reply. */
export function parseStream(stdout: string): Reply {
  const lines = stdout.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line) as StreamLine);
  const toolCalls: ToolCall[] = lines.flatMap((line) => blocks(line, 'tool_use', 'assistant').map((block) => ({ name: block.name ?? '', input: block.input })));
  const nameOf = new Map(lines.flatMap((line) => blocks(line, 'tool_use', 'assistant')).map((block) => [block.id, block.name ?? ''] as const));
  const toolResults: ToolResult[] = lines.flatMap((line) => blocks(line, 'tool_result', 'user').map((block) => ({ tool: nameOf.get(block.tool_use_id) ?? '', text: resultText(block.content) })));
  // A server that failed to start leaves the model with no tools and no error, which would score as tools that do not help.
  const failed = lines.flatMap((line) => line.mcp_servers ?? []).filter((server) => server.status !== 'connected');
  if (failed.length > 0) throw new Error(`MCP server ${failed.map((server) => `${server.name} (${server.status})`).join(', ')} did not start under claude.`);
  const result = lines.find((line) => line.type === 'result');
  if (!result?.usage || result.result === undefined) throw new Error(`claude ended without a result: ${stdout.slice(-300)}`);
  if (result.is_error) throw new Error(`claude reported an error: ${result.result}`);
  const { usage } = result;
  return {
    text: result.result,
    toolCalls,
    toolResults,
    inputTokens: usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens,
    outputTokens: usage.output_tokens,
  };
}

export type Tools = { target: Target; allowed: ToolInfo[]; all: ToolInfo[] };

/**
 * Sends each question to `claude -p`, so a run bills the logged-in account's plan and not an API key.
 * It starts in an empty folder with none of Claude Code's own tools, no settings, no skills and no Chrome integration, whose browser tools
 * would otherwise reach a baseline run and let it look answers up on the web. With `tools`
 * the only tools are the server's `allowed` ones. Without, there are none, which is the baseline.
 */
export function claudeCliAsk({ model, system, tools, timeoutMs = 300_000 }: { model: string; system: string; tools?: Tools; timeoutMs?: number }): Ask {
  const cwd = mkdtempSync(join(tmpdir(), 'mcp-eval-run-'));
  const args = [
    '-p',
    '--model', model,
    '--tools', '',
    '--strict-mcp-config',
    '--no-chrome',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--output-format', 'stream-json',
    '--verbose',
    '--system-prompt', system,
  ];
  if (tools !== undefined) {
    const config = join(cwd, 'servers.json');
    writeFileSync(config, JSON.stringify({ mcpServers: { [tools.target.name]: tools.target.config } }));
    const qualified = (list: ToolInfo[]) => list.map((tool) => `mcp__${tools.target.name}__${tool.name}`);
    const refused = tools.all.filter((tool) => !tools.allowed.includes(tool));
    args.push('--mcp-config', config, '--allowedTools', qualified(tools.allowed).join(','));
    if (refused.length > 0) args.push('--disallowedTools', qualified(refused).join(','));
  }
  const once = (question: string) =>
    new Promise<Reply>((resolve, reject) => {
      const child = execFile('claude', [...args, '--', question], { cwd, timeout: timeoutMs, maxBuffer: 50_000_000 }, (error, stdout, stderr) => {
        if (error) return reject(new Error(`claude exited with an error: ${stderr.trim() || error.message}`));
        try {
          resolve(parseStream(stdout));
        } catch (parseError) {
          reject(parseError);
        }
      });
      child.stdin?.end();
    });
  return async (question) => {
    try {
      return await once(question);
    } catch {
      return once(question);
    }
  };
}
