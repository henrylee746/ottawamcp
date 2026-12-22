import { noteFor } from './changelog-notes.ts';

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

const PUBLIC_TYPES = new Set(['feat', 'fix', 'perf']);

/** Feat or fix commits that still only matter to people working on the repository. */
const INTERNAL_CHANGES = new Set(['#73', '#71', '#74', '#65', '#97', '#40']);

export function isPublicChange(commit: Commit): boolean {
  if (INTERNAL_CHANGES.has(`#${commit.pullRequest}`)) return false;
  if (commit.type) {
    if (!PUBLIC_TYPES.has(commit.type)) return false;
    return !(commit.scope ?? '').split(',').includes('eval');
  }
  return noteFor(commit) !== null;
}

export function publicChangelog(days: ChangelogDay[]): ChangelogDay[] {
  return days
    .map((day) => ({ date: day.date, commits: day.commits.filter(isPublicChange) }))
    .filter((day) => day.commits.length > 0);
}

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

export type ChangeGroup = 'new' | 'improved' | 'fixed';
export type ChangeScope = 'all' | 'web' | 'server';
export type ChangelogGroup<T extends Pick<Commit, 'type'> = Commit> = { group: ChangeGroup; commits: T[] };
export type ChangelogMonth<T extends { date: string; commits: readonly unknown[] } = ChangelogDay> = {
  month: string;
  days: T[];
  updateCount: number;
};

const GROUP_ORDER: readonly ChangeGroup[] = ['new', 'improved', 'fixed'];
const CHANGE_GROUP_BY_TYPE = new Map<string, ChangeGroup>([
  ['fix', 'fixed'],
  ['perf', 'improved'],
  ['feat', 'new'],
]);

export function changeGroup(commit: Pick<Commit, 'type'>): ChangeGroup {
  return (commit.type ? CHANGE_GROUP_BY_TYPE.get(commit.type) : undefined) ?? 'new';
}

export function matchesScope(commit: Pick<Commit, 'scope'>, scope: ChangeScope): boolean {
  if (scope === 'all') return true;
  return (commit.scope ?? '').split(',').includes(scope);
}

export function groupDayCommits<T extends Pick<Commit, 'type'>>(commits: T[]): ChangelogGroup<T>[] {
  const buckets = new Map<ChangeGroup, T[]>();
  for (const commit of commits) {
    const group = changeGroup(commit);
    const list = buckets.get(group);
    if (list) list.push(commit);
    else buckets.set(group, [commit]);
  }
  return GROUP_ORDER.flatMap((group) => {
    const list = buckets.get(group);
    return list ? [{ group, commits: list }] : [];
  });
}

export function groupChangelogByMonth<T extends { date: string; commits: readonly unknown[] }>(days: T[]): ChangelogMonth<T>[] {
  const months = new Map<string, { days: T[]; updateCount: number }>();
  for (const day of days) {
    const month = day.date.slice(0, 7);
    const existing = months.get(month);
    if (existing) {
      existing.days.push(day);
      existing.updateCount += day.commits.length;
    } else {
      months.set(month, { days: [day], updateCount: day.commits.length });
    }
  }
  return [...months].map(([month, { days: monthDays, updateCount }]) => ({ month, days: monthDays, updateCount }));
}
