import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Language } from '../language.ts';
import { SiteNote } from './site-note.tsx';
import { TopBar } from './page-controls.tsx';

type GuidePageProps = {
  className?: string;
  /** A way up to the parent page, for the pages that have no tab of their own. */
  back?: { href: string; label: string; navLabel: string };
  languageSwitch: ReactNode;
  title: string;
  intro: string;
  children: ReactNode;
};

export function GuidePage({ className, back, languageSwitch, title, intro, children }: GuidePageProps) {
  return (
    <>
      <TopBar>{languageSwitch}</TopBar>
      <main className={className ? `guide ${className}` : 'guide'}>
        {back && (
          <header className="guide-head">
            <nav className="guide-nav" aria-label={back.navLabel}>
              <Link className="language guide-back" href={back.href} prefetch>
                <span aria-hidden="true">←</span>
                <span>{back.label}</span>
              </Link>
            </nav>
          </header>
        )}
        <div className="guide-hero">
          <h1>{title}</h1>
          <p className="guide-intro">{intro}</p>
        </div>
        {children}
        <SiteNote />
      </main>
    </>
  );
}

export function LanguageLink({ language, path, label }: { language: Language; path: string; label: string }) {
  const other = language === 'en' ? 'fr' : 'en';
  return (
    <Link className="language" href={`/${other}${path}`} lang={other} replace prefetch={false}>
      {label}
    </Link>
  );
}
