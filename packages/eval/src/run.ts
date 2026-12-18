/**
 * Asks a model every question through the `claude` CLI and writes results/<baseline|with-tools>-<model>-run<N>.json.
 *   node src/run.ts [--tools none|ottawa] [--model claude-sonnet-5-5] [--run 1] [--limit 5]
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runSet, summarise } from './baseline.ts';
import { claudeCliAsk, type Tools } from './claude-cli.ts';
import type { QuestionSet } from './questions.ts';

const { values } = parseArgs({ options: { model: { type: 'string', default: 'claude-sonnet-5-5' }, tools: { type: 'string', default: 'none' }, run: { type: 'string', default: '1' }, limit: { type: 'string' } } });
const root = join(import.meta.dirname, '..');
const set = JSON.parse(readFileSync(join(root, 'questions.json'), 'utf8')) as QuestionSet;
if (values.limit !== undefined) set.questions = set.questions.slice(0, Number(values.limit));

const model = values.model!;
if (values.tools !== 'none' && values.tools !== 'ottawa') throw new Error('--tools is none or ottawa.');
const tools: Tools = values.tools;
const results = await runSet(set, claudeCliAsk({ model, tools }), 3);
const summary = summarise(results);

mkdirSync(join(root, 'results'), { recursive: true });
const file = join(root, 'results', `${tools === 'none' ? 'baseline' : 'with-tools'}-${model}-run${values.run}.json`);
writeFileSync(file, `${JSON.stringify({ model, tools, runner: 'claude -p', ranAt: new Date().toISOString(), feed: set.feed, summary, results }, null, 2)}\n`);

console.log(`${model} with tools ${tools}: ${summary.correct}/${summary.total} correct (${Math.round(summary.accuracy * 100)}%), ${summary.noAnswerLine} without an ANSWER line, ${summary.toolCalls} tool calls.`);
for (const [category, { total, correct }] of Object.entries(summary.byCategory)) console.log(`  ${category}: ${correct}/${total}`);
console.log(`Wrote ${file}`);
