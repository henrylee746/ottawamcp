import Link from 'next/link';
import type { ReactNode } from 'react';
import type { Language } from '../language.ts';
import { SiteNote } from './site-note.tsx';
import { ThemeToggle } from './theme-toggle.tsx';

type GuidePageProps = {
  className?: string;
  navLabel: string;
  backHref: string;
  backLabel: string;
  languageSwitch: ReactNode;
  title: string;
  intro: string;
  children: ReactNode;
};

export function GuidePage({ className, navLabel, backHref, backLabel, languageSwitch, title, intro, children }: GuidePageProps) {
  return (
    <main className={className ? `guide ${className}` : 'guide'}>
      <header className="guide-head">
        <nav className="guide-nav" aria-label={navLabel}>
          <Link className="language guide-back" href={backHref}>
            <span aria-hidden="true">←</span>
            <span>{backLabel}</span>
          </Link>
          <div className="header-controls">
            <ThemeToggle />
            {languageSwitch}
          </div>
        </nav>
      </header>
      <div className="guide-hero">
        <h1>{title}</h1>
        <p className="guide-intro">{intro}</p>
      </div>
      {children}
      <SiteNote />
    </main>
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
