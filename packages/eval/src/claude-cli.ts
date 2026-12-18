import { execFile } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SYSTEM_PROMPT, type Ask, type Reply } from './baseline.ts';

/**
 * Sends each question to `claude -p`, so a run bills the logged-in account's plan and not an API key.
 * It starts in an empty folder with no tools, no MCP servers, no settings and no skills, so only the
 * model's own knowledge answers.
 */
export function claudeCliAsk({ model }: { model: string }): Ask {
  const cwd = mkdtempSync(join(tmpdir(), 'ottawamcp-eval-'));
  const args = [
    '-p',
    '--model', model,
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--output-format', 'json',
    '--system-prompt', SYSTEM_PROMPT,
  ];
  const once = (question: string) =>
    new Promise<Reply>((resolve, reject) => {
      const child = execFile('claude', [...args, question], { cwd, timeout: 180_000, maxBuffer: 10_000_000 }, (error, stdout, stderr) => {
        if (error) return reject(new Error(`claude exited with an error: ${stderr.trim() || error.message}`));
        try {
          const body = JSON.parse(stdout) as {
            is_error: boolean;
            result: string;
            usage: { input_tokens: number; cache_creation_input_tokens: number; cache_read_input_tokens: number; output_tokens: number };
          };
          if (body.is_error) return reject(new Error(`claude reported an error: ${body.result}`));
          const { usage } = body;
          resolve({
            text: body.result,
            inputTokens: usage.input_tokens + usage.cache_creation_input_tokens + usage.cache_read_input_tokens,
            outputTokens: usage.output_tokens,
          });
        } catch (parseError) {
          reject(new Error(`claude printed something other than JSON: ${stdout.slice(0, 200)} (${String(parseError)})`));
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
