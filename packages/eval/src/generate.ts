import type { Ask } from './baseline.ts';
import type { ToolInfo } from './mcp-server.ts';
import type { Matcher, Question, QuestionSet } from './questions.ts';
import { matches } from './score.ts';

/** Some candidates are dropped by `screen`, so the model is asked for more than a tool's share. */
const OVERSAMPLE = 1.5;

export const GENERATOR_SYSTEM =
  'You write evaluation questions for one tool of an MCP server. You can call all of the server\'s read-only tools, and you are told which one to write about. ' +
  'Explore that tool first: call it several times with different inputs, so you see real data. Call the other tools only to find inputs for it, such as an id. ' +
  'Then write the questions. Every question must:\n' +
  '- be answered by the result of the tool you were told to write about, not by another tool.\n' +
  '- have one right answer that you copied exactly from that tool\'s result. Do not compute, count or infer it.\n' +
  '- be hard to answer from memory. Prefer specific facts over common knowledge.\n' +
  '- say what shape the answer takes: a code, a name, a number, or a list of names.\n' +
  '- not contain its own answer, and not mention tool names.\n' +
  '- ask about data that stays the same from hour to hour. Skip live, current and "right now" data.\n' +
  '- stand alone, with no reference to the other questions.\n' +
  'Keep every answer short.\n' +
  'Give "expected" as one of: {"kind":"exact","value":"..."} for one code, number or proper name, never for a phrase; ' +
  '{"kind":"set","items":["..."]} when the answer is a list and every item must be right; ' +
  '{"kind":"contains","items":["..."]} when the reply has to name these items but may say more, which is right for a phrase: list its key words.\n' +
  'Finish with one fenced json block and nothing after it: ' +
  '{"about":"...","questions":[{"question":"...","expected":{...}}]}. ' +
  '"about" completes the sentence "You answer questions about ...": a short phrase for the subject of the whole server, with no tool names.';

/** The ask for one tool: the whole tool list, so the model can find inputs, and the one tool to write about. */
export function generatorRequest(count: number, tools: ToolInfo[], focus: ToolInfo): string {
  const list = tools.map((tool) => `- ${tool.name}: ${tool.description.split('\n')[0]?.slice(0, 160) ?? ''}`).join('\n');
  return `The server has these tools:\n${list}\n\nWrite ${Math.ceil(count * OVERSAMPLE)} questions about ${focus.name}.`;
}

export type Candidate = { category: string; question: string; expected: Matcher };

/** The model sees a tool as mcp__<server>__<tool>. */
const isTool = (seen: string, tool: string) => seen === tool || seen.endsWith(`__${tool}`);

type Raw = { about?: unknown; questions?: unknown };

const isText = (value: unknown): value is string => typeof value === 'string' && value.trim() !== '';
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.every(isText);

function toMatcher(value: unknown): Matcher | null {
  const raw = (value ?? {}) as { kind?: unknown; value?: unknown; items?: unknown };
  if (raw.kind === 'exact' && isText(raw.value)) return { kind: 'exact', value: raw.value };
  if ((raw.kind === 'set' || raw.kind === 'contains') && isTexts(raw.items)) return { kind: raw.kind, items: raw.items };
  return null;
}

/** Reads the model's final json block. The questions are checked one by one, because one bad entry should not lose the rest. */
export function parseGenerated(reply: string): { about: string; candidates: Candidate[]; malformed: number } {
  const fenced = [...reply.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)].map((match) => match[1] ?? '');
  const body = fenced.at(-1) ?? reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1);
  let raw: Raw;
  try {
    raw = JSON.parse(body) as Raw;
  } catch {
    throw new Error(`The generator did not end with a json block. Its reply ended: ${reply.slice(-300)}`);
  }
  if (!isText(raw.about) || !Array.isArray(raw.questions)) throw new Error('The generator\'s json needs an "about" phrase and a "questions" list.');
  const candidates: Candidate[] = [];
  for (const entry of raw.questions as { question?: unknown; expected?: unknown }[]) {
    const expected = toMatcher(entry.expected);
    if (!isText(entry.question) || expected === null) continue;
    candidates.push({ category: '', question: entry.question.trim(), expected });
  }
  return { about: raw.about.trim(), candidates, malformed: raw.questions.length - candidates.length };
}

export type Dropped = { question: string; reason: string };

const wanted = (matcher: Matcher) => (matcher.kind === 'exact' ? [matcher.value] : matcher.items);

/**
 * Keeps the first `count` candidates whose answer can be checked. An answer counts only when it appears in what
 * a tool returned, which catches an answer the model made up or worked out. The check never runs the model again,
 * so no question is chosen because the tools-arm model happens to solve it.
 */
export function screen(candidates: Candidate[], toolResults: string[], count: number): { questions: Question[]; dropped: Dropped[] } {
  const seen = new Set<string>();
  const questions: Question[] = [];
  const dropped: Dropped[] = [];
  const evidence = toolResults.join('\n');
  for (const candidate of candidates) {
    const items = { kind: 'contains' as const, items: wanted(candidate.expected) };
    const reason = seen.has(candidate.question)
      ? 'a duplicate'
      : // One item given away is enough: what is left of the answer is then partly a guess at wording.
        items.items.some((item) => matches({ kind: 'contains', items: [item] }, candidate.question))
        ? 'the question contains its answer'
        : !matches(items, evidence)
          ? 'the answer is in no tool result'
          : null;
    seen.add(candidate.question);
    if (reason !== null) dropped.push({ question: candidate.question, reason });
    else if (questions.length < count)
      questions.push({
        id: `q${String(questions.length + 1).padStart(2, '0')}`,
        category: candidate.category,
        language: 'en',
        question: candidate.question,
        expected: candidate.expected,
        source: `generated from the results of ${candidate.category}`,
      });
  }
  return { questions, dropped };
}

export type ToolOutcome = { tool: string; written: number; kept: number; dropped: Dropped[]; malformed: number; toolCalls: number; error?: string };
export type Generated = { set: QuestionSet; dropped: Dropped[]; malformed: number; toolCalls: number; perTool: ToolOutcome[] };

/**
 * Asks `ask` for questions about each tool in turn, `concurrency` at a time, and keeps about `count / tools` from each.
 * One session for the whole server let the model write about whichever tool it explored first. Here each session is
 * told its tool, and a question survives only if its answer is in that tool's own results.
 */
export async function generateSet({ ask, tools, count, server, about, concurrency = 3, onTool }: {
  ask: Ask;
  tools: ToolInfo[];
  count: number;
  server: string;
  about?: string | undefined;
  concurrency?: number;
  onTool?: (outcome: ToolOutcome) => void;
}): Promise<Generated> {
  const share = Math.max(1, Math.ceil(count / tools.length));
  const kept = new Map<string, Question[]>();
  const perTool: ToolOutcome[] = [];
  const subjects: string[] = [];
  let next = 0;
  const worker = async () => {
    for (let index = next++; index < tools.length; index = next++) {
      const tool = tools[index]!;
      let outcome: ToolOutcome;
      try {
        const reply = await ask(generatorRequest(share, tools, tool));
        const parsed = parseGenerated(reply.text);
        for (const candidate of parsed.candidates) candidate.category = tool.name;
        const evidence = reply.toolResults.filter((result) => isTool(result.tool, tool.name)).map((result) => result.text);
        const screened = screen(parsed.candidates, evidence, share);
        kept.set(tool.name, screened.questions);
        subjects.push(parsed.about);
        outcome = { tool: tool.name, written: parsed.candidates.length, kept: screened.questions.length, dropped: screened.dropped, malformed: parsed.malformed, toolCalls: reply.toolCalls.length };
      } catch (error) {
        outcome = { tool: tool.name, written: 0, kept: 0, dropped: [], malformed: 0, toolCalls: 0, error: error instanceof Error ? error.message : String(error) };
      }
      perTool[index] = outcome;
      onTool?.(outcome);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, tools.length) }, worker));
  if (perTool.every((outcome) => outcome.error !== undefined)) throw new Error(`Every tool failed. The first: ${perTool[0]?.error}`);

  // Take one question from each tool in turn, so a short count still reaches every tool.
  const questions: Question[] = [];
  const seen = new Set<string>();
  for (let round = 0; questions.length < count; round++) {
    const row = tools.map((tool) => kept.get(tool.name)?.[round]).filter((question): question is Question => question !== undefined);
    if (row.length === 0) break;
    for (const question of row) {
      if (questions.length >= count || seen.has(question.question)) continue;
      seen.add(question.question);
      questions.push({ ...question, id: `q${String(questions.length + 1).padStart(2, '0')}` });
    }
  }
  return {
    set: { about: about ?? subjects[0] ?? server, feed: { server, generatedAt: new Date().toISOString() }, questions },
    dropped: perTool.flatMap((outcome) => outcome.dropped),
    malformed: perTool.reduce((sum, outcome) => sum + outcome.malformed, 0),
    toolCalls: perTool.reduce((sum, outcome) => sum + outcome.toolCalls, 0),
    perTool,
  };
}
