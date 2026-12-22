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
const INTERNAL_CHANGES = new Set([
  '#73',
  '#71',
  '#74',
  '#65',
  '#97',
  '#40',
]);

/** Older commits with no conventional type that a rider or MCP user would notice. */
const PUBLIC_UNTYPED = new Set([
  '2d9219cac4af99f30bad312ca2a1a3330e72cb6e',
  '63375beff3e77782747339b39417aaaf29590959',
  'fee54811c4af335754483ac36eda3cf982c6f66f',
  '49f92ed60954f02b81f50b2ecd14c554b9f092bf',
  '6d65fadd56cf07e4d99c744db3cd58630005885c',
  'a549f7c4203c361c7f68c0b8cb032bcacd6e1684',
  '838e14b2d48bd18925dfab861b348cfdd3d93693',
  '3e4adeefe473078466836781bd6aeacbb9981537',
  '3c9e72b076fbcb8d20cfed825bc29793d2be8d8d',
  '7d2046d95b20652442ce55d0ab118a4ddabdbee0',
  '28876dd53ac225d5bf59d886232ff29ebdc0ea1c',
  'c3a5cdab6fe90419b52bf4ee33bdeb6f20eb2eff',
  '84694a67f9b2e2a6476b29a3c472f61257089cf4',
  'f3d8108d1726174ad667d202005d376e5227237d',
  '42e4dc35116f955df2b3f48737212303a29da8c9',
  'bfbf77ebf48329a4f95b1e5c2a6bb6b6e08d13d5',
  '274fd8eaffb7c11d549e6ce90bc1a8acda0587f1',
  '20b10d11d651796aeccbaab7f14ae990c10a4d74',
  'fb6a802181ad29290f5ad03d1c270d8f1c493b0b',
  'f93e0b8c75367e31a52d99addda4c50e3c6f6e1a',
  '33b01875f4429aaa47036e56b1e58f9da285fa4e',
  'd2302f327f4a6843cc73a30da1066df501b35bd5',
  'ac970af4d0181e18828e1a139206a4418c8bb174',
  'b0f27bce5978dcb206250c98001ee9c296366411',
  'aea6578f32fc12a82b68978459bc3233b1a5ad27',
  '056421a187d317b0ae446b6daf7dcd7d1dcc9df3',
  '5a5a4023fdae0033e320e990105b8f7e57af1be1',
  'ddfae0be098ea2b0934cf24c2075834fe407c1a5',
  'b8e5f56e346f4af99a9728e9542d334fbc959980',
  '8a461718ce6b799bd9db15c41c46605442ec875b',
]);

export function isPublicChange(commit: Commit): boolean {
  const key = commit.pullRequest != null ? `#${commit.pullRequest}` : commit.hash;
  if (INTERNAL_CHANGES.has(key) || INTERNAL_CHANGES.has(commit.hash)) return false;
  if (commit.type) {
    if (!PUBLIC_TYPES.has(commit.type)) return false;
    return !(commit.scope ?? '').split(',').includes('eval');
  }
  return PUBLIC_UNTYPED.has(commit.hash);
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
