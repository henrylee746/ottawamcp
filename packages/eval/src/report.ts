import type { RunFile } from './results.ts';

export type ArmStats = { runs: number; accuracy: number; meanToolCalls: number; meanTokens: number; meanMs: number };

export type Comparison = {
  model: string;
  server: string;
  questions: number;
  baseline: ArmStats;
  tools: ArmStats;
  /** Question ids where the tools arm got a larger share of its runs right, a smaller share, or the same share. */
  helped: string[];
  hurt: string[];
  unchanged: number;
  /** Two-sided sign test on helped against hurt. Questions that did not change carry no information. */
  signTestP: number | null;
  byCategory: Record<string, { total: number; baseline: number; tools: number }>;
  /** Questions where the tools arm never called a tool in any run. */
  noToolCall: string[];
  /** Tools the model could call and never did, or null when the runs do not say which tools were allowed. */
  untouchedTools: string[] | null;
};

const mean = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);

function stats(runs: RunFile[]): ArmStats {
  return {
    runs: runs.length,
    accuracy: mean(runs.map((run) => run.summary.accuracy)),
    meanToolCalls: mean(runs.map((run) => run.summary.toolCalls)),
    meanTokens: mean(runs.map((run) => run.summary.inputTokens + run.summary.outputTokens)),
    meanMs: mean(runs.map((run) => run.summary.meanMs)),
  };
}

/** The share of an arm's runs that got each question right. */
function rates(runs: RunFile[]): Map<string, number> {
  const right = new Map<string, number>();
  for (const run of runs) for (const result of run.results) right.set(result.id, (right.get(result.id) ?? 0) + (result.correct ? 1 : 0));
  return new Map([...right].map(([id, count]) => [id, count / runs.length]));
}

/** Probability of a split at least this uneven among `n` questions that changed, if the tools made no difference. */
export function signTest(helped: number, hurt: number): number | null {
  const n = helped + hurt;
  if (n === 0) return null;
  const k = Math.min(helped, hurt);
  let tail = 0;
  let choose = 1;
  for (let i = 0; i <= k; i++) {
    tail += choose;
    choose = (choose * (n - i)) / (i + 1);
  }
  return Math.min(1, (2 * tail) / 2 ** n);
}

/** Pairs the two arms question by question. Both arms must have run the same questions with the same model. */
export function compare(baselineRuns: RunFile[], toolRuns: RunFile[]): Comparison {
  const first = toolRuns[0];
  if (first === undefined || baselineRuns.length === 0) throw new Error('A comparison needs at least one baseline run and one run with tools.');
  const ids = first.results.map((result) => result.id);
  const sameQuestions = (run: RunFile) => run.results.length === ids.length && run.results.every((result, index) => result.id === ids[index]);
  if (![...baselineRuns, ...toolRuns].every(sameQuestions)) throw new Error('The runs were not all made on the same questions.');

  const base = rates(baselineRuns);
  const withTools = rates(toolRuns);
  const helped = ids.filter((id) => withTools.get(id)! > base.get(id)!);
  const hurt = ids.filter((id) => withTools.get(id)! < base.get(id)!);

  const byCategory: Comparison['byCategory'] = {};
  for (const result of first.results) {
    const cell = (byCategory[result.category] ??= { total: 0, baseline: 0, tools: 0 });
    cell.total += 1;
    cell.baseline += base.get(result.id)!;
    cell.tools += withTools.get(result.id)!;
  }

  const calls = (id: string) => toolRuns.flatMap((run) => run.results.filter((result) => result.id === id).flatMap((result) => result.toolCalls));
  const prefix = `mcp__${first.tools}__`;
  const called = new Set(toolRuns.flatMap((run) => run.results.flatMap((result) => result.toolCalls.map((call) => call.name.replace(prefix, '')))));
  const allowed = first.allowedTools;

  return {
    model: first.model,
    server: first.tools,
    questions: ids.length,
    baseline: stats(baselineRuns),
    tools: stats(toolRuns),
    helped,
    hurt,
    unchanged: ids.length - helped.length - hurt.length,
    signTestP: signTest(helped.length, hurt.length),
    byCategory,
    noToolCall: ids.filter((id) => calls(id).length === 0),
    untouchedTools: allowed === undefined ? null : allowed.filter((name) => !called.has(name)),
  };
}

const percent = (share: number) => `${Math.round(share * 100)}%`;
const fixed = (value: number) => (Math.round(value * 10) / 10).toString();

export function formatReport(c: Comparison): string {
  const row = (label: string, a: string, b: string) => `  ${label.padEnd(22)}${a.padStart(14)}${b.padStart(14)}`;
  const lines = [
    `${c.server} on ${c.model}: ${c.questions} questions, ${c.baseline.runs} baseline run(s) and ${c.tools.runs} run(s) with tools`,
    '',
    row('', 'without tools', 'with tools'),
    row('accuracy', percent(c.baseline.accuracy), percent(c.tools.accuracy)),
    row('tool calls per run', fixed(c.baseline.meanToolCalls), fixed(c.tools.meanToolCalls)),
    row('tokens per run', Math.round(c.baseline.meanTokens).toString(), Math.round(c.tools.meanTokens).toString()),
    row('mean seconds per question', fixed(c.baseline.meanMs / 1000), fixed(c.tools.meanMs / 1000)),
    '',
    `Question by question: the tools helped on ${c.helped.length}, hurt on ${c.hurt.length}, and made no difference on ${c.unchanged}.` +
      (c.signTestP === null ? '' : ` Sign test p = ${c.signTestP < 0.001 ? '<0.001' : c.signTestP.toFixed(3)}.`),
    ...(c.hurt.length > 0 ? [`  Hurt: ${c.hurt.join(', ')}. Read these transcripts first.`] : []),
    '',
    'By category (right answers, summed over runs and divided by runs):',
    ...Object.entries(c.byCategory).map(([category, cell]) => row(`  ${category} (${cell.total})`, fixed(cell.baseline), fixed(cell.tools))),
  ];
  if (c.noToolCall.length > 0) lines.push('', `The model never called a tool on ${c.noToolCall.length} question(s): ${c.noToolCall.join(', ')}. A tool description may not say when to use it.`);
  if (c.untouchedTools !== null && c.untouchedTools.length > 0) lines.push('', `Tools no run called: ${c.untouchedTools.join(', ')}.`);
  return lines.join('\n');
}
