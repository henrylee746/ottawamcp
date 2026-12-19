import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CHANGELOG_COPY } from '../../../src/changelog-copy.ts';
import { noteFor } from '../../../src/changelog-notes.ts';
import { parseChangelog } from '../../../src/changelog.ts';
import { isLanguage, LANGUAGES } from '../../../src/language.ts';
import '../mcp/mcp-guide.css';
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
  return existsSync(path) ? parseChangelog(readFileSync(path, 'utf8')) : [];
}

export default async function Page({ params }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const copy = CHANGELOG_COPY[lang];
  const other = lang === 'en' ? 'fr' : 'en';
  const days = loadChangelog();
  const longDate = (date: string) => new Date(date).toLocaleDateString(`${lang}-CA`, { dateStyle: 'long', timeZone: 'UTC' });

  return (
    <main className="guide">
      <header className="guide-head">
        <nav className="guide-nav" aria-label={copy.navLabel}>
          <Link className="language guide-back" href={`/${lang}/mcp`}>
            <span aria-hidden="true">←</span>
            <span>{copy.backToGuide}</span>
          </Link>
          <Link className="language" href={`/${other}/changelog`} lang={other} replace prefetch={false}>
            {copy.otherLanguage}
          </Link>
        </nav>
      </header>
      <div className="guide-hero">
        <h1>{copy.title}</h1>
        <p className="guide-intro">{days.length > 0 ? copy.intro : copy.empty}</p>
      </div>
      {days.map(({ date, commits }) => (
        <section key={date} className="guide-section" aria-labelledby={`day-${date}`}>
          <h2 id={`day-${date}`}>
            <time dateTime={date}>{longDate(date)}</time>
          </h2>
          <ul className="changes">
            {commits.map((commit) => {
              const note = noteFor(commit);
              return (
                <li key={commit.hash} className="change">
                  <span className="change-type" data-type={commit.type ?? undefined}>
                    {commit.breaking ? copy.breaking : commit.type && (copy.type[commit.type] ?? commit.type)}
                  </span>
                  <span className="change-body">
                    <span className="change-plain">{note ? note[lang] : commit.subject}</span>
                    <span className="change-dev" lang="en">
                      {commit.message}
                    </span>
                  </span>
                  <a href={commit.pullRequest ? `${REPOSITORY}/pull/${commit.pullRequest}` : `${REPOSITORY}/commit/${commit.hash}`}>
                    {commit.pullRequest ? `#${commit.pullRequest}` : commit.hash.slice(0, 7)}
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </main>
  );
}
