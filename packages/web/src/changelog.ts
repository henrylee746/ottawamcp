export type Commit = {
  hash: string;
  /** The conventional commit type, such as `feat`. Null for a title written before the repository used them. */
  type: string | null;
  scope: string | null;
  breaking: boolean;
  subject: string;
  /** The commit title without the pull-request suffix, for developers reading the changelog. */
  message: string;
  pullRequest: number | null;
};

export type ChangelogDay = { date: string; commits: Commit[] };

/** Reads what `bun run changelog` writes: one commit a line, newest first, as hash, date and title between tabs. */
export function parseChangelog(log: string): ChangelogDay[] {
  const days = new Map<string, Commit[]>();
  for (const line of log.split(/\r?\n/)) {
    if (!line) continue;
    const [, hash, date, title] = /^([0-9a-f]+)\t(\d{4}-\d{2}-\d{2})\t(.+)$/.exec(line) ?? [];
    if (!hash || !date || !title) throw new Error(`Not a changelog line: ${line}`);
    const [, text = title, pullRequest] = /^(.*) \(#(\d+)\)$/.exec(title) ?? [];
    const [, type, scope, bang, subject] = /^([a-z]+)(?:\(([^)]+)\))?(!)?: (.+)$/.exec(text) ?? [];
    const commit: Commit = {
      hash,
      type: type ?? null,
      scope: scope ?? null,
      breaking: bang === '!',
      subject: subject ?? text,
      message: text,
      pullRequest: pullRequest ? Number(pullRequest) : null,
    };
    days.set(date, [...(days.get(date) ?? []), commit]);
  }
  return [...days].map(([date, commits]) => ({ date, commits }));
}
