/** How an answer line is judged. Every kind compares normalised text: no case, accents or punctuation. */
export type Matcher =
  | { kind: 'exact'; value: string }
  | { kind: 'set'; items: readonly string[] }
  | { kind: 'contains'; items: readonly string[] };

export type Question = {
  id: string;
  category: 'stop-code' | 'stop-name' | 'routes' | 'route' | 'timetable' | 'park-and-ride';
  language: 'en' | 'fr';
  question: string;
  expected: Matcher;
  /** What the answer was computed from, so a reviewer can rerun it. */
  source: string;
};

export type QuestionSet = {
  /** The data the answers came from. Answers are right for this timetable and this day only. */
  feed: { timetableImportedAt: string; timetableLastModified: string; serviceDate: string; parkAndRideFetchedAt: string };
  questions: Question[];
};
