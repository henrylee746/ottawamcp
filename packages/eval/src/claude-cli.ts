import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SYSTEM_PROMPT, type Ask, type Reply, type ToolCall } from './baseline.ts';

export type Tools = 'none' | 'ottawa';

const SERVER_BIN = join(import.meta.dirname, '..', '..', 'server', 'dist', 'bin.js');
const MCP_NAME = 'ottawa';

type StreamLine = {
  type: string;
  message?: { content?: { type: string; name?: string; input?: unknown }[] };
  is_error?: boolean;
  result?: string;
  usage?: { input_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number; output_tokens: number };
};

/** Reads `claude -p --output-format stream-json`: the tool calls the model made and its final reply. */
export function parseStream(stdout: string): Reply {
  const lines = stdout.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line) as StreamLine);
  const toolCalls: ToolCall[] = lines.flatMap((line) =>
    line.type === 'assistant' ? (line.message?.content ?? []).filter((block) => block.type === 'tool_use').map((block) => ({ name: block.name ?? '', input: block.input })) : [],
  );
  const result = lines.find((line) => line.type === 'result');
  if (!result?.usage || result.result === undefined) throw new Error(`claude ended without a result: ${stdout.slice(-300)}`);
  if (result.is_error) throw new Error(`claude reported an error: ${result.result}`);
  const { usage } = result;
  return {
    text: result.result,
    toolCalls,
    inputTokens: usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens,
    outputTokens: usage.output_tokens,
  };
}

/**
 * Sends each question to `claude -p`, so a run bills the logged-in account's plan and not an API key.
 * It starts in an empty folder with none of Claude Code's own tools, no settings and no skills. With
 * `tools: 'ottawa'` the only tools are this repository's server, started over stdio from its built `dist`.
 */
export function claudeCliAsk({ model, tools }: { model: string; tools: Tools }): Ask {
  const cwd = mkdtempSync(join(tmpdir(), 'ottawamcp-run-'));
  const args = [
    '-p',
    '--model', model,
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--output-format', 'stream-json',
    '--verbose',
    '--system-prompt', SYSTEM_PROMPT,
  ];
  if (tools === 'ottawa') {
    if (!existsSync(SERVER_BIN)) throw new Error(`${SERVER_BIN} is missing. Run \`bun run build\` first.`);
    const config = join(cwd, 'servers.json');
    // A refresh would swap the timetable under a run, and the answers are for one timetable.
    writeFileSync(config, JSON.stringify({ mcpServers: { [MCP_NAME]: { command: 'node', args: [SERVER_BIN], env: { OTTAWA_GTFS_AUTO_REFRESH: '0' } } } }));
    args.push('--mcp-config', config, '--allowedTools', `mcp__${MCP_NAME}`);
  }
  const once = (question: string) =>
    new Promise<Reply>((resolve, reject) => {
      const child = execFile('claude', [...args, '--', question], { cwd, timeout: 300_000, maxBuffer: 50_000_000 }, (error, stdout, stderr) => {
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
