import type { Ask } from './baseline.ts';
import type { ToolInfo } from './mcp-server.ts';
import type { Matcher, Question, QuestionSet } from './questions.ts';
import { matches } from './score.ts';

/** Some candidates are dropped by `screen`, so the model is asked for more than the set needs. */
const OVERSAMPLE = 1.5;

export const GENERATOR_SYSTEM =
  'You write evaluation questions for an MCP server. You can call the server\'s read-only tools. ' +
  'Explore them first: call each tool several times with different inputs, so you see real data. ' +
  'Then write the questions. Every question must:\n' +
  '- have one right answer that you copied exactly from a tool result you saw. Do not compute, count or infer it.\n' +
  '- be hard to answer from memory. Prefer specific facts over common knowledge.\n' +
  '- say what shape the answer takes: a code, a name, a number, or a list of names.\n' +
  '- not contain its own answer, and not mention tool names.\n' +
  '- ask about data that stays the same from hour to hour. Skip live, current and "right now" data.\n' +
  '- stand alone, with no reference to the other questions.\n' +
  'Spread the questions across the tools: no tool may supply more than a third of them, and every tool with facts that stay put needs at least one. Keep every answer short.\n' +
  'Give "expected" as one of: {"kind":"exact","value":"..."} for one code, number or proper name, never for a phrase; ' +
  '{"kind":"set","items":["..."]} when the answer is a list and every item must be right; ' +
  '{"kind":"contains","items":["..."]} when the reply has to name these items but may say more, which is right for a phrase: list its key words.\n' +
  'Finish with one fenced json block and nothing after it: ' +
  '{"about":"...","questions":[{"tools":["..."],"question":"...","expected":{...}}]}. ' +
  '"about" completes the sentence "You answer questions about ...": a short phrase for the subject, with no tool names. ' +
  '"tools" lists the tools whose results hold the answer, by their plain names.';

export function generatorRequest(count: number, tools: ToolInfo[]): string {
  const list = tools.map((tool) => `- ${tool.name}: ${tool.description.split('\n')[0]?.slice(0, 160) ?? ''}`).join('\n');
  return `The server has these tools:\n${list}\n\nWrite ${Math.ceil(count * OVERSAMPLE)} questions.`;
}

export type Candidate = { category: string; question: string; expected: Matcher };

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
  for (const entry of raw.questions as { tools?: unknown; question?: unknown; expected?: unknown }[]) {
    const expected = toMatcher(entry.expected);
    if (!isText(entry.question) || !isTexts(entry.tools) || expected === null) continue;
    candidates.push({ category: entry.tools[0]!, question: entry.question.trim(), expected });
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

export type Generated = { set: QuestionSet; dropped: Dropped[]; malformed: number; toolCalls: number };

/** Has a model explore the server through `ask` and write `count` questions with checked answers. */
export async function generateSet({ ask, tools, count, server, about }: { ask: Ask; tools: ToolInfo[]; count: number; server: string; about?: string | undefined }): Promise<Generated> {
  const reply = await ask(generatorRequest(count, tools));
  const parsed = parseGenerated(reply.text);
  // Claude shows a model its tools as mcp__<server>__<tool>, and the model sometimes copies that.
  for (const candidate of parsed.candidates) candidate.category = candidate.category.replace(`mcp__${server}__`, '');
  const { questions, dropped } = screen(parsed.candidates, reply.toolResults, count);
  return {
    set: { about: about ?? parsed.about, feed: { server, generatedAt: new Date().toISOString() }, questions },
    dropped,
    malformed: parsed.malformed,
    toolCalls: reply.toolCalls.length,
  };
}
