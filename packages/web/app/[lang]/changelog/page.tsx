import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CHANGELOG_COPY } from '../../../src/changelog-copy.ts';
import { noteFor } from '../../../src/changelog-notes.ts';
import { parseChangelog, publicChangelog } from '../../../src/changelog.ts';
import { ChangelogView, type ChangelogViewDay } from '../../../src/components/changelog-view.tsx';
import { LanguageLink } from '../../../src/components/guide-page.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { ThemeToggle } from '../../../src/components/theme-toggle.tsx';
import { isLanguage, LANGUAGES, type Language } from '../../../src/language.ts';
import './changelog.css';

// The commit list is written before the site is built, so the page is built once with it.
export const dynamic = 'force-static';

const REPOSITORY = 'https://github.com/henrylee746/ottawamcp';

type Props = { params: Promise<{ lang: string }> };

export function generateStaticParams() {
  return LANGUAGES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: CHANGELOG_COPY[lang].title, description: CHANGELOG_COPY[lang].description };
}

function loadChangelog() {
  const path = join(process.cwd(), 'changelog.txt');
  return existsSync(path) ? publicChangelog(parseChangelog(readFileSync(path, 'utf8'))) : [];
}

function toViewDays(days: ReturnType<typeof loadChangelog>, lang: Language): ChangelogViewDay[] {
  return days.map(({ date, commits }) => ({
    date,
    commits: commits.map((commit) => {
      const note = noteFor(commit);
      const refLabel = commit.pullRequest ? `#${commit.pullRequest}` : commit.hash.slice(0, 7);
      const href = commit.pullRequest
        ? `${REPOSITORY}/pull/${commit.pullRequest}`
        : `${REPOSITORY}/commit/${commit.hash}`;
      const badge = commit.scope ? `${commit.scope} · ${refLabel}` : refLabel;
      return {
        hash: commit.hash,
        type: commit.type,
        scope: commit.scope,
        message: commit.message,
        note: note ? note[lang] : commit.subject,
        href,
        refLabel,
        badge,
      };
    }),
  }));
}

export default async function Page({ params }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const copy = CHANGELOG_COPY[lang];
  const days = toViewDays(loadChangelog(), lang);
  const latestDate = days[0]?.date ?? null;
  const updatedDate = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString(`${lang}-CA`, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC',
    });

  return (
    <div className="cl-page">
      <header className="cl-topbar">
        <nav className="cl-topbar-inner" aria-label={copy.navLabel}>
          <Link className="cl-back" href={`/${lang}`}>
            <span aria-hidden="true">←</span>
            <span>{copy.backToPlanner}</span>
          </Link>
          <div className="cl-topbar-controls">
            <ThemeToggle />
            <LanguageLink language={lang} path="/changelog" label={copy.otherLanguage} />
          </div>
        </nav>
      </header>

      <main className="cl-main">
        <section className="cl-hero">
          <div className="cl-eyebrow">
            <span className="cl-eyebrow-brand">OTTAWAMCP</span>
            <span className="cl-divider" aria-hidden="true" />
            <span className="cl-eyebrow-label">{copy.eyebrow}</span>
          </div>
          <div className="cl-hero-grid">
            <h1 className="cl-title">
              {copy.heroLine1}
              <br />
              {copy.heroLine2}
            </h1>
            <p className="cl-lead">
              {latestDate ? (
                <>
                  <span className="cl-lead-updated">
                    {copy.updatedPrefix} {updatedDate(latestDate)}.
                  </span>{' '}
                  {copy.intro}
                </>
              ) : (
                copy.empty
              )}
            </p>
          </div>
        </section>

        {days.length > 0 && <ChangelogView lang={lang} days={days} latestDate={latestDate} />}
      </main>

      <footer className="cl-footer">
        <SiteNote />
      </footer>
    </div>
  );
}
