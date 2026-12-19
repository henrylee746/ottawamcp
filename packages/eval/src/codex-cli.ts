import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import type { Ask, Reply, ToolCall, ToolResult } from './baseline.ts';
import type { Tools } from './claude-cli.ts';

type Item = {
  type: string;
  text?: string;
  server?: string;
  tool?: string;
  arguments?: unknown;
  result?: { content?: { type: string; text?: string }[] } | null;
  error?: { message?: string } | string | null;
};

type StreamLine = {
  type: string;
  message?: string;
  error?: { message: string };
  item?: Item;
  usage?: { input_tokens: number; cached_input_tokens?: number; output_tokens: number };
};

const errorText = (error: NonNullable<Item['error']>) => (typeof error === 'string' ? error : (error.message ?? JSON.stringify(error)));

export function parseCodexStream(stdout: string): Reply {
  const lines = stdout.split('\n').filter((line) => line.trim() !== '').map((line) => JSON.parse(line) as StreamLine);
  const failure = lines.find((line) => line.type === 'error' || line.type === 'turn.failed');
  if (failure !== undefined) throw new Error(`codex reported an error: ${failure.message ?? failure.error?.message}`);
  const items = lines.filter((line) => line.type === 'item.completed').map((line) => line.item!);
  // Codex always offers its own MCP resource tools under the server name `codex`, even with no server configured.
  const calls = items.filter((item) => item.type === 'mcp_tool_call' && item.server !== 'codex');
  const nameOf = (item: Item) => (item.server ? `mcp__${item.server}__${item.tool}` : (item.tool ?? ''));
  const toolCalls: ToolCall[] = calls.map((item) => ({ name: nameOf(item), input: item.arguments ?? {} }));
  const toolResults: ToolResult[] = calls.map((item) => ({
    tool: nameOf(item),
    text: item.error ? errorText(item.error) : (item.result?.content ?? []).map((part) => part.text ?? '').join('\n'),
  }));
  const messages = items.filter((item) => item.type === 'agent_message');
  const usage = lines.find((line) => line.type === 'turn.completed')?.usage;
  if (usage === undefined || messages.length === 0) throw new Error(`codex ended without a result: ${stdout.slice(-300)}`);
  return {
    text: messages.at(-1)!.text ?? '',
    toolCalls,
    toolResults,
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
  };
}

export function buildCodexArgs({ model, system, tools }: { model: string; system: string; tools?: Tools }): string[] {
  const args = [
    'exec',
    '--ephemeral',
    '--ignore-user-config',
    '--ignore-rules',
    '--skip-git-repo-check',
    '--model', model,
    '--json',
    '-c', 'approval_policy="never"',
    '-c', 'sandbox_mode="read-only"',
    '-c', 'features.shell_tool=false',
    '-c', 'features.unified_exec=false',
    '-c', 'features.multi_agent=false',
    '-c', 'features.apps=false',
    '-c', 'features.plugins=false',
    '-c', 'features.hooks=false',
    '-c', 'web_search="disabled"',
    '-c', `developer_instructions=${JSON.stringify(system)}`,
  ];
  if (tools !== undefined) {
    const { name, config } = tools.target;
    const server = `mcp_servers.${name}`;
    if ('url' in config) {
      args.push('-c', `${server}.url=${JSON.stringify(config.url)}`);
    } else {
      // Codex splits an override's key on every dot, so the env goes in as one inline table and its keys stay whole.
      const env = Object.entries(config.env).map(([key, value]) => `${JSON.stringify(key)}=${JSON.stringify(value)}`);
      args.push('-c', `${server}.command=${JSON.stringify(config.command)}`, '-c', `${server}.args=${JSON.stringify(config.args)}`, '-c', `${server}.env={${env.join(', ')}}`);
    }
    args.push('-c', `${server}.required=true`, '-c', `${server}.enabled_tools=${JSON.stringify(tools.allowed.map((tool) => tool.name))}`);
  }
  args.push('-');
  return args;
}

/** On Windows, npm installs `codex.cmd`, which `execFile` cannot start without a shell, so run its script with Node instead. */
function codexCommand(): { file: string; prefix: string[] } {
  if (process.platform !== 'win32') return { file: 'codex', prefix: [] };
  for (const dir of (process.env.PATH ?? '').split(delimiter).filter((dir) => dir !== '')) {
    if (existsSync(join(dir, 'codex.exe'))) return { file: join(dir, 'codex.exe'), prefix: [] };
    const script = join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    if (existsSync(join(dir, 'codex.cmd')) && existsSync(script)) return { file: process.execPath, prefix: [script] };
  }
  return { file: 'codex', prefix: [] };
}

export function codexCliAsk({ model, system, tools, timeoutMs = 300_000 }: { model: string; system: string; tools?: Tools; timeoutMs?: number }): Ask {
  const cwd = mkdtempSync(join(tmpdir(), 'mcp-eval-codex-'));
  const [exec, ...rest] = buildCodexArgs({ model, system, ...(tools === undefined ? {} : { tools }) });
  const { file, prefix } = codexCommand();
  const args = [...prefix, exec!, '--cd', cwd, ...rest];
  const once = (question: string) =>
    new Promise<Reply>((resolve, reject) => {
      const child = execFile(file, args, { cwd, timeout: timeoutMs, maxBuffer: 50_000_000 }, (error, stdout, stderr) => {
        if (error) return reject(new Error(`codex exited with an error: ${stderr.trim() || error.message}`));
        try {
          resolve(parseCodexStream(stdout));
        } catch (parseError) {
          reject(parseError);
        }
      });
      child.stdin?.end(question);
    });
  return async (question) => {
    try {
      return await once(question);
    } catch {
      return once(question);
    }
  };
}
