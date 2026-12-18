import type { Matcher, Question, QuestionSet } from './questions.ts';
import { grade } from './score.ts';

/** The system prompt for every run, with tools or without, so the tools are the only difference between two scores. */
export function systemPrompt(about: string): string {
  return (
    `You answer questions about ${about}. ` +
    'If you have tools that can look the answer up, use them. If you have none, answer from what you know and give your best guess when you are unsure. ' +
    'Keep your reasoning short. End your reply with one final line of the form "ANSWER: <answer>". ' +
    'Put only the answer on that line, in the format the question asks for: digits for a code or a number, 24-hour HH:MM for a time, ' +
    'yes or no, or a comma-separated list.'
  );
}

export type ToolCall = { name: string; input: unknown };

/** What one tool call returned, with the tool's name as the model saw it. Generation checks its answers against these. */
export type ToolResult = { tool: string; text: string };
export type Reply = { text: string; toolCalls: ToolCall[]; toolResults: ToolResult[]; inputTokens: number; outputTokens: number };
export type Ask = (question: string) => Promise<Reply>;

export type Result = {
  id: string;
  category: string;
  language: Question['language'];
  expected: Matcher;
  reply: string;
  answer: string | null;
  correct: boolean;
  ms: number;
  toolCalls: ToolCall[];
  inputTokens: number;
  outputTokens: number;
};

export type Summary = {
  total: number;
  correct: number;
  accuracy: number;
  /** Replies that never wrote an ANSWER line. They count as wrong. */
  noAnswerLine: number;
  byCategory: Record<string, { total: number; correct: number }>;
  byLanguage: Record<string, { total: number; correct: number }>;
  meanMs: number;
  toolCalls: number;
  inputTokens: number;
  outputTokens: number;
};

export async function runSet(set: QuestionSet, ask: Ask, concurrency = 4): Promise<Result[]> {
  const results: Result[] = new Array(set.questions.length);
  let next = 0;
  const worker = async () => {
    for (let index = next++; index < set.questions.length; index = next++) {
      const question = set.questions[index]!;
      const started = performance.now();
      const reply = await ask(question.question);
      results[index] = {
        id: question.id,
        category: question.category,
        language: question.language,
        expected: question.expected,
        reply: reply.text,
        ...grade(question.expected, reply.text),
        ms: Math.round(performance.now() - started),
        toolCalls: reply.toolCalls,
        inputTokens: reply.inputTokens,
        outputTokens: reply.outputTokens,
      };
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, set.questions.length) }, worker));
  return results;
}

export function summarise(results: Result[]): Summary {
  const tally = (key: 'category' | 'language') => {
    const groups: Record<string, { total: number; correct: number }> = {};
    for (const result of results) {
      const group = (groups[result[key]] ??= { total: 0, correct: 0 });
      group.total += 1;
      if (result.correct) group.correct += 1;
    }
    return groups;
  };
  const correct = results.filter((result) => result.correct).length;
  return {
    total: results.length,
    correct,
    accuracy: results.length === 0 ? 0 : correct / results.length,
    noAnswerLine: results.filter((result) => result.answer === null).length,
    byCategory: tally('category'),
    byLanguage: tally('language'),
    meanMs: results.length === 0 ? 0 : Math.round(results.reduce((sum, result) => sum + result.ms, 0) / results.length),
    toolCalls: results.reduce((sum, result) => sum + result.toolCalls.length, 0),
    inputTokens: results.reduce((sum, result) => sum + result.inputTokens, 0),
    outputTokens: results.reduce((sum, result) => sum + result.outputTokens, 0),
  };
}
