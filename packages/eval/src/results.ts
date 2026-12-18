import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Result, Summary } from './baseline.ts';
import type { QuestionSet } from './questions.ts';

/** One pass over the question set. `tools` is `none` for the baseline and the server's name otherwise. */
export type RunFile = {
  model: string;
  tools: string;
  runner: string;
  ranAt: string;
  feed: QuestionSet['feed'];
  /** The tools the model could call, so the report can name the ones it never touched. Absent in the first Ottawa runs. */
  allowedTools?: string[];
  summary: Summary;
  results: Result[];
};

const fileName = (run: Pick<RunFile, 'model' | 'tools'>, number: number) => `${run.tools === 'none' ? 'baseline' : 'with-tools'}-${run.model}-run${number}.json`;

export function writeRun(dir: string, run: RunFile, number: number): string {
  const results = join(dir, 'results');
  mkdirSync(results, { recursive: true });
  const file = join(results, fileName(run, number));
  writeFileSync(file, `${JSON.stringify(run, null, 2)}\n`);
  return file;
}

export function readRuns(dir: string): RunFile[] {
  const results = join(dir, 'results');
  if (!existsSync(results)) return [];
  return readdirSync(results)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(readFileSync(join(results, name), 'utf8')) as RunFile);
}
