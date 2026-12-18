import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';

/** How often one tool was called and how often it failed. */
export const toolUsageSchema = z.object({
  calls: z.number().describe('Calls since the server started, failed ones included.'),
  errors: z.number().describe('Calls that threw or answered with an error result.'),
});

/** Tool usage since this process started. Only tool names and counts, never what was asked or by whom. */
export const usageSchema = z.object({
  since: z.string().describe('When this server process started, as an ISO instant. The counts restart from zero on every restart.'),
  tools: z.record(z.string(), toolUsageSchema),
});

export type ToolUsage = z.infer<typeof toolUsageSchema>;
export type Usage = z.infer<typeof usageSchema>;

export type UsageMeter = {
  /** Runs one tool call and counts it. A throw is counted and rethrown unchanged. */
  measure<T>(tool: string, run: () => T | Promise<T>): Promise<T>;
  snapshot(): Usage;
};

const isErrorResult = (result: unknown) => typeof result === 'object' && result !== null && 'isError' in result && result.isError === true;

/** In-memory counts per tool name. `since` is the time given here, normally the process start. */
export function createUsageMeter(since: Temporal.Instant = Temporal.Now.instant()): UsageMeter {
  const tools = new Map<string, { calls: number; errors: number }>();
  const entry = (tool: string) => {
    let counts = tools.get(tool);
    if (counts === undefined) tools.set(tool, (counts = { calls: 0, errors: 0 }));
    return counts;
  };
  return {
    async measure(tool, run) {
      const counts = entry(tool);
      counts.calls += 1;
      try {
        const result = await run();
        if (isErrorResult(result)) counts.errors += 1;
        return result;
      } catch (error) {
        counts.errors += 1;
        throw error;
      }
    },
    snapshot: () => ({ since: since.toString(), tools: Object.fromEntries([...tools].sort(([a], [b]) => a.localeCompare(b)).map(([name, counts]) => [name, { ...counts }])) }),
  };
}

/** The one place calls are counted: every tool registered on this server afterwards, `registerAppTool` included, goes through the meter. */
export function meterTools(server: McpServer, meter: UsageMeter): void {
  const register = server.registerTool.bind(server) as (name: string, config: unknown, handler: (...args: unknown[]) => unknown) => unknown;
  server.registerTool = ((name: string, config: unknown, handler: (...args: unknown[]) => unknown) =>
    register(name, config, (...args) => meter.measure(name, () => handler(...args)))) as typeof server.registerTool;
}
