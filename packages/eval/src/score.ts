import type { Matcher } from './questions.ts';

const ANSWER_LINE = /^[ \t*_#>-]*(?:answer|réponse|reponse)[ \t*_]*:[ \t*_]*(.+?)[ \t*_]*$/gimu;

/** The text after the last `ANSWER:` line, or null when the reply never committed to one. */
export function answerLine(reply: string): string | null {
  let last: string | null = null;
  for (const match of reply.matchAll(ANSWER_LINE)) last = match[1] ?? null;
  return last;
}

/** Lower case, no accents, and every run of other characters is one space. `7:05` becomes `07 05`. */
export function normalise(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\b(\d):(\d\d)\b/g, '0$1:$2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const LIST_SEPARATOR = /[,;]|\band\b|\bet\b/giu;

function items(text: string): Set<string> {
  return new Set(text.split(LIST_SEPARATOR).map(normalise).filter((item) => item !== ''));
}

export function matches(matcher: Matcher, answer: string): boolean {
  switch (matcher.kind) {
    case 'exact':
      return normalise(answer) === normalise(matcher.value);
    case 'set': {
      const given = items(answer);
      const wanted = new Set(matcher.items.map(normalise));
      return given.size === wanted.size && [...wanted].every((item) => given.has(item));
    }
    case 'contains': {
      const padded = ` ${normalise(answer)} `;
      return matcher.items.every((item) => padded.includes(` ${normalise(item)} `));
    }
  }
}

/** A reply is right only when it ends in an `ANSWER:` line that matches. */
export function grade(matcher: Matcher, reply: string): { answer: string | null; correct: boolean } {
  const answer = answerLine(reply);
  return { answer, correct: answer !== null && matches(matcher, answer) };
}
