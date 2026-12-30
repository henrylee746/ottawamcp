'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { CHANGELOG_COPY } from '../changelog-copy.ts';
import {
  groupChangelogByMonth,
  groupDayCommits,
  matchesScope,
  type ChangeScope,
} from '../changelog.ts';
import type { Language } from '../language.ts';

export type ChangelogViewCommit = {
  hash: string;
  type: string | null;
  scope: string | null;
  message: string;
  note: string;
  href: string;
  refLabel: string;
  badge: string;
};

export type ChangelogViewDay = {
  date: string;
  commits: ChangelogViewCommit[];
};

const SCOPES: readonly ChangeScope[] = ['all', 'web', 'server'];
const REPOSITORY = 'https://github.com/henrylee746/ottawamcp';

function formatShortMonth(month: string, lang: Language): string {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString(`${lang}-CA`, {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function formatShortDate(date: string, lang: Language): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(`${lang}-CA`, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function formatMetaDate(date: string, lang: Language): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString(`${lang}-CA`, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function ChangelogView({
  lang,
  days,
  latestDate,
}: {
  lang: Language;
  days: ChangelogViewDay[];
  latestDate: string | null;
}) {
  const copy = CHANGELOG_COPY[lang];
  const [scope, setScope] = useState<ChangeScope>('all');

  const months = useMemo(() => {
    const filteredDays = days
      .map((day) => ({
        date: day.date,
        commits: day.commits.filter((commit) => matchesScope(commit, scope)),
      }))
      .filter((day) => day.commits.length > 0);
    return groupChangelogByMonth(filteredDays);
  }, [days, scope]);

  const totalCount = useMemo(
    () => months.reduce((sum, month) => sum + month.updateCount, 0),
    [months],
  );

  const summary = latestDate
    ? `${copy.updatedPrefix} ${formatMetaDate(latestDate, lang)} · ${copy.updateCount(totalCount)}.`
    : `${copy.updateCount(totalCount)}.`;

  return (
    <div className="cl-body">
      <div className="cl-filters" role="group" aria-label={copy.filtersLabel}>
        {SCOPES.map((item) => (
          <button
            key={item}
            type="button"
            className="cl-filter"
            aria-pressed={scope === item}
            onClick={() => setScope(item)}
          >
            {copy.filter[item]}
          </button>
        ))}
      </div>

      <div className="cl-meta">
        <div className="cl-meta-left">
          <span className="cl-meta-scope">{copy.filterArea[scope]}</span>
          <span className="cl-divider" aria-hidden="true" />
          <span className="cl-meta-summary" aria-live="polite">
            {summary}
          </span>
        </div>
        <div className="cl-meta-links">
          <Link prefetch className="cl-meta-link" href={`/${lang}/mcp`}>
            <span>{copy.links.mcp}</span>
            <span className="cl-meta-arrow" aria-hidden="true">→</span>
          </Link>
          <a className="cl-meta-link" href={REPOSITORY}>
            <span>{copy.links.github}</span>
            <span className="cl-meta-arrow" aria-hidden="true">→</span>
          </a>
        </div>
      </div>

      {months.length === 0 ? (
        <p className="cl-empty-filter">{copy.emptyFilter}</p>
      ) : (
        <div className="cl-months">
          {months.map(({ month, days: monthDays, updateCount }) => (
            <section key={month} className="cl-month" aria-labelledby={`month-${month}`}>
              <div className="cl-month-rail">
                <h2 id={`month-${month}`}>{formatShortMonth(month, lang)}</h2>
                <p>{copy.updateCount(updateCount)}</p>
              </div>
              <div className="cl-days">
                {monthDays.map(({ date, commits }) => (
                  <article key={date} id={date} className="cl-day">
                    <a className="cl-date" href={`#${date}`}>
                      <time dateTime={date}>{formatShortDate(date, lang)}</time>
                    </a>
                    <div className="cl-groups">
                      {groupDayCommits(commits).map(({ group, commits: groupCommits }) => (
                        <div key={group} className="cl-group">
                          <p className="cl-group-label">{copy.group[group]}</p>
                          <ul className="cl-list">
                            {groupCommits.map((commit) => (
                              <li key={commit.hash}>
                                <details className="cl-item">
                                  <summary className="cl-summary">
                                    <span className="cl-note">{commit.note}</span>
                                    <span className="cl-badge" aria-hidden="true">
                                      {commit.badge}
                                    </span>
                                  </summary>
                                  <p className="cl-dev" lang="en">
                                    {commit.message}{' '}
                                    <a href={commit.href}>{commit.refLabel}</a>
                                  </p>
                                </details>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
