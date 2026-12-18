#!/usr/bin/env node
/**
 * Point this at an MCP server. It writes questions from the server's tools, asks a model each question with and
 * without them, and reports the difference. Every model call goes through `claude -p`, so it bills the logged-in plan.
 *
 *   mcp-eval tools    [server]                  what the server offers, and which tools a run may call
 *   mcp-eval generate [server] [--count 20]     write questions about each tool into <dir>/questions.json
 *   mcp-eval run      [server] [--arm both]     ask every question and write <dir>/results/*.json
 *   mcp-eval report   [--model M]               compare the runs already in <dir>
 *
 * The server is `--url <https://...>` or a command after `--`:  mcp-eval run -- node dist/bin.js
 * Other options: --dir mcp-eval/<name>, --name <label>, --env KEY=VALUE (repeatable), --allow tool,tool,
 * --model claude-sonnet-5-5, --about "<subject>", --run 1, --limit N, --concurrency 3.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runSet, summarise, systemPrompt } from './baseline.ts';
import { claudeCliAsk } from './claude-cli.ts';
import { GENERATOR_SYSTEM, generateSet } from './generate.ts';
import { inspectServer, safeName, usableTools, type Inspection, type ServerConfig, type Target } from './mcp-server.ts';
import type { QuestionSet } from './questions.ts';
import { compare, formatReport } from './report.ts';
import { readRuns, writeRun } from './results.ts';

const argv = process.argv.slice(2);
const dash = argv.indexOf('--');
const serverCommand = dash === -1 ? [] : argv.slice(dash + 1);
const { values, positionals } = parseArgs({
  args: dash === -1 ? argv : argv.slice(0, dash),
  allowPositionals: true,
  options: {
    url: { type: 'string' },
    name: { type: 'string' },
    env: { type: 'string', multiple: true },
    allow: { type: 'string' },
    dir: { type: 'string' },
    model: { type: 'string', default: 'claude-sonnet-5-5' },
    about: { type: 'string' },
    count: { type: 'string', default: '20' },
    arm: { type: 'string', default: 'both' },
    run: { type: 'string', default: '1' },
    limit: { type: 'string' },
    concurrency: { type: 'string', default: '3' },
  },
});
const command = positionals[0];
const model = values.model!;

function serverConfig(): ServerConfig {
  if (values.url !== undefined) return { type: 'http', url: values.url };
  // claude runs in an empty folder, so a path that only exists from here must be spelled out in full.
  const [bin, ...args] = serverCommand.map((part) => (!part.startsWith('-') && existsSync(part) ? resolve(part) : part));
  if (bin === undefined) throw new Error('Name the server: --url <https://...>, or its command after `--`, as in `-- node dist/bin.js`.');
  const env = Object.fromEntries((values.env ?? []).map((pair) => [pair.slice(0, pair.indexOf('=')), pair.slice(pair.indexOf('=') + 1)]));
  return { command: bin, args, env };
}

async function connect(): Promise<{ target: Target; inspection: Inspection; allowed: Inspection['tools'] }> {
  const config = serverConfig();
  const inspection = await inspectServer(config);
  const label = values.name ?? inspection.serverName ?? ('url' in config ? new URL(config.url).hostname : 'server');
  const allowed = usableTools(inspection.tools, values.allow?.split(',').map((name) => name.trim()));
  if (allowed.length === 0) throw new Error(`None of the server's ${inspection.tools.length} tools has readOnlyHint set, so none is safe to call unasked. Mark the read-only ones, or pass --allow tool,tool.`);
  return { target: { name: safeName(label), config }, inspection, allowed };
}

const dirFor = (target?: Target) => values.dir ?? join('mcp-eval', target?.name ?? 'server');

function readSet(dir: string): QuestionSet {
  const file = join(dir, 'questions.json');
  if (!existsSync(file)) throw new Error(`${file} does not exist. Run \`generate\` first.`);
  const set = JSON.parse(readFileSync(file, 'utf8')) as QuestionSet;
  if (values.limit !== undefined) set.questions = set.questions.slice(0, Number(values.limit));
  return set;
}

function printReport(dir: string): void {
  const runs = readRuns(dir).filter((run) => run.model === model);
  const baseline = runs.filter((run) => run.tools === 'none');
  const withTools = runs.filter((run) => run.tools !== 'none');
  if (baseline.length === 0 || withTools.length === 0) throw new Error(`${dir}/results needs a baseline run and a run with tools for ${model}. Run both arms first.`);
  console.log(`\n${formatReport(compare(baseline, withTools))}`);
}

if (command === 'tools') {
  const { target, inspection, allowed } = await connect();
  console.log(`${target.name}: ${inspection.tools.length} tools, ${allowed.length} a run may call.`);
  for (const tool of inspection.tools) console.log(`  ${allowed.includes(tool) ? 'run ' : 'skip'}  ${tool.name}${tool.readOnly ? '' : '  (no readOnlyHint)'}`);
} else if (command === 'generate') {
  const { target, inspection, allowed } = await connect();
  const dir = dirFor(target);
  const count = Number(values.count);
  console.log(`Writing ${count} questions about ${target.name}, one session per tool (${allowed.length} of ${inspection.tools.length} tools, ${values.concurrency} at a time). This takes a few minutes.`);
  const ask = claudeCliAsk({ model, system: GENERATOR_SYSTEM, tools: { target, allowed, all: inspection.tools }, timeoutMs: 1_800_000 });
  const { set, dropped, malformed, toolCalls, perTool } = await generateSet({
    ask,
    tools: allowed,
    count,
    server: target.name,
    about: values.about,
    concurrency: Number(values.concurrency),
    onTool: (outcome) => console.log(`  ${outcome.tool}: ${outcome.error === undefined ? outcome.written === 0 ? 'wrote no questions (the model found nothing with a fixed answer)' : `wrote ${outcome.written}, kept ${outcome.kept}, dropped ${outcome.dropped.length}` : `failed (${outcome.error.slice(0, 120)})`}`),
  });
  if (set.questions.length === 0) throw new Error(perTool.every((outcome) => outcome.written === 0) ? 'The model wrote no questions. The tools may return only live data, which has no fixed answer to check.' : `Every candidate was dropped. First reasons: ${dropped.slice(0, 3).map((item) => item.reason).join('; ') || `${malformed} malformed`}.`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'questions.json'), `${JSON.stringify(set, null, 2)}\n`);
  console.log(`Kept ${set.questions.length} of ${count} questions after ${toolCalls} tool calls. Dropped ${dropped.length} unchecked and ${malformed} malformed.`);
  for (const item of dropped) console.log(`  dropped (${item.reason}): ${item.question}`);
  const tally = set.questions.reduce<Record<string, number>>((counts, question) => ({ ...counts, [question.category]: (counts[question.category] ?? 0) + 1 }), {});
  const untouched = perTool.filter((outcome) => tally[outcome.tool] === undefined).map((outcome) => outcome.tool);
  console.log(`Questions per tool: ${Object.entries(tally).map(([name, n]) => `${name} ${n}`).join(', ')}.${untouched.length > 0 ? ` No question uses: ${untouched.join(', ')}. Those tools stay untested, so read their rows in the report with that in mind.` : ''}`);
  if (set.questions.length < count) console.log(`Fewer than ${count} survived. Run generate again, or raise --count.`);
  console.log(`Wrote ${join(dir, 'questions.json')}. Read the questions before trusting a score from them: the answers were copied from the server's own output.`);
} else if (command === 'run') {
  const arms = values.arm === 'both' ? ['baseline', 'tools'] : [values.arm];
  if (arms.some((arm) => arm !== 'baseline' && arm !== 'tools')) throw new Error('--arm is baseline, tools or both.');
  const needsServer = arms.includes('tools');
  const connected = needsServer ? await connect() : undefined;
  const dir = dirFor(connected?.target);
  const set = readSet(dir);
  const system = values.about === undefined ? systemPrompt(set.about) : systemPrompt(values.about);
  for (const arm of arms) {
    const tools = arm === 'tools' && connected !== undefined ? { target: connected.target, allowed: connected.allowed, all: connected.inspection.tools } : undefined;
    const results = await runSet(set, claudeCliAsk({ model, system, ...(tools === undefined ? {} : { tools }) }), Number(values.concurrency));
    const summary = summarise(results);
    const file = writeRun(
      dir,
      {
        model,
        tools: tools?.target.name ?? 'none',
        runner: 'claude -p',
        ranAt: new Date().toISOString(),
        feed: set.feed,
        ...(tools === undefined ? {} : { allowedTools: tools.allowed.map((tool) => tool.name) }),
        summary,
        results,
      },
      Number(values.run),
    );
    console.log(`${arm}: ${summary.correct}/${summary.total} correct, ${summary.noAnswerLine} without an ANSWER line, ${summary.toolCalls} tool calls. Wrote ${file}`);
  }
  if (arms.length === 2) printReport(dir);
} else if (command === 'report') {
  if (values.dir === undefined) throw new Error('report needs --dir, the folder with questions.json and results/.');
  printReport(values.dir);
} else {
  console.error(`Usage: mcp-eval <tools|generate|run|report> [options] [-- server command]\nOptions are listed in the README: https://www.npmjs.com/package/@ottawamcp/eval`);
  process.exitCode = 1;
}
