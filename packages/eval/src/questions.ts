/** How an answer line is judged. Every kind compares normalised text: no case, accents or punctuation. */
export type Matcher =
  | { kind: 'exact'; value: string }
  | { kind: 'set'; items: readonly string[] }
  | { kind: 'contains'; items: readonly string[] };

export type Question = {
  id: string;
  /** A grouping for the report. A generated set uses the tool the answer came from. */
  category: string;
  language: 'en' | 'fr';
  question: string;
  expected: Matcher;
  /** What the answer was computed from, so a reviewer can rerun it. */
  source: string;
};

export type QuestionSet = {
  /** What the questions are about, in a phrase. It goes into the system prompt: "You answer questions about <about>." */
  about: string;
  /** The data the answers came from, so a reader knows how old they are. Answers are right for that data only. */
  feed: Record<string, string>;
  questions: Question[];
};
