import * as z from 'zod/v4';

const MatcherSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('exact'), value: z.string() }),
  z.object({ kind: z.literal('set'), items: z.array(z.string()) }),
  z.object({ kind: z.literal('contains'), items: z.array(z.string()) }),
]);

export const CATEGORIES = ['stop-code', 'stop-name', 'routes', 'route', 'timetable', 'park-and-ride'] as const;
export type Category = (typeof CATEGORIES)[number];

const QuestionSetSchema = z.object({
  feed: z.object({ serviceDate: z.string(), timetableLastModified: z.string(), parkAndRideFetchedAt: z.string() }),
  questions: z.array(z.object({ id: z.string(), category: z.enum(CATEGORIES), language: z.enum(['en', 'fr']), question: z.string(), expected: MatcherSchema })),
});

const RunSchema = z.object({
  model: z.string(),
  tools: z.enum(['none', 'ottawa']),
  ranAt: z.string(),
  results: z.array(
    z.object({
      id: z.string(),
      answer: z.string().nullable(),
      correct: z.boolean(),
      ms: z.number(),
      toolCalls: z.array(z.object({ name: z.string() })),
      inputTokens: z.number(),
      outputTokens: z.number(),
    }),
  ),
});

export type Arm = {
  /** Every run of this arm, in the order the files were given. */
  runs: number;
  /** Share of the questions answered right, in each run. */
  accuracyPerRun: number[];
  accuracy: number;
  /** Mean number of right answers per run, and how many questions the category has. */
  byCategory: Record<Category, { correct: number; total: number }>;
  secondsPerQuestion: number;
  toolCallsPerQuestion: number;
  inputTokensPerQuestion: number;
  outputTokensPerQuestion: number;
};

export type QuestionRow = {
  id: string;
  category: Category;
  language: 'en' | 'fr';
  question: string;
  expected: string;
  /** Right answers out of the runs, and the answers given, for each arm. */
  without: { right: number; answers: (string | null)[] };
  with: { right: number; answers: (string | null)[] };
};

export type EvalReport = {
  model: string;
  ranAt: string;
  serviceDate: string;
  without: Arm;
  with: Arm;
  rows: QuestionRow[];
};

const mean = (values: number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);
const written = (matcher: z.infer<typeof MatcherSchema>) => (matcher.kind === 'exact' ? matcher.value : matcher.items.join(', '));

type QuestionSet = z.infer<typeof QuestionSetSchema>;
type Run = z.infer<typeof RunSchema>;

function parse(questionsJson: unknown, runFiles: unknown[]) {
  const set = QuestionSetSchema.parse(questionsJson);
  const runs = runFiles.map((file) => RunSchema.parse(file));
  for (const run of runs) {
    if (run.results.length !== set.questions.length || run.results.some((result, index) => result.id !== set.questions[index]!.id)) {
      throw new Error('A result file does not match the question set. Run the questions again.');
    }
  }
  return { set, runs };
}

export function buildEvalReports(questionsJson: unknown, runFiles: unknown[]): EvalReport[] {
  const { set, runs } = parse(questionsJson, runFiles);
  const modelsInAppearanceOrder = [...new Set(runs.map((run) => run.model))];
  return modelsInAppearanceOrder.flatMap((model) => pairedArmReport(set, runs.filter((run) => run.model === model)) ?? []);
}

function pairedArmReport(set: QuestionSet, runs: Run[]): EvalReport | null {
  const noTools = runs.filter((run) => run.tools === 'none');
  const withTools = runs.filter((run) => run.tools === 'ottawa');
  if (noTools.length === 0 || withTools.length === 0) return null;

  const arm = (group: Run[]): Arm => {
    const categories = Object.fromEntries(CATEGORIES.map((category) => [category, { correct: 0, total: 0 }])) as Arm['byCategory'];
    for (const [index, question] of set.questions.entries()) {
      const cell = categories[question.category];
      cell.total += 1;
      cell.correct += group.filter((run) => run.results[index]!.correct).length / group.length;
    }
    const all = group.flatMap((run) => run.results);
    return {
      runs: group.length,
      accuracyPerRun: group.map((run) => run.results.filter((result) => result.correct).length / run.results.length),
      accuracy: mean(group.map((run) => run.results.filter((result) => result.correct).length / run.results.length)),
      byCategory: categories,
      secondsPerQuestion: mean(all.map((result) => result.ms)) / 1000,
      toolCallsPerQuestion: mean(all.map((result) => result.toolCalls.length)),
      inputTokensPerQuestion: mean(all.map((result) => result.inputTokens)),
      outputTokensPerQuestion: mean(all.map((result) => result.outputTokens)),
    };
  };

  const cell = (group: Run[], index: number) => ({
    right: group.filter((run) => run.results[index]!.correct).length,
    answers: group.map((run) => run.results[index]!.answer),
  });

  return {
    model: runs[0]!.model,
    ranAt: withTools.map((run) => run.ranAt).sort().at(-1)!,
    serviceDate: set.feed.serviceDate,
    without: arm(noTools),
    with: arm(withTools),
    rows: set.questions.map((question, index) => ({
      id: question.id,
      category: question.category,
      language: question.language,
      question: question.question,
      expected: written(question.expected),
      without: cell(noTools, index),
      with: cell(withTools, index),
    })),
  };
}
