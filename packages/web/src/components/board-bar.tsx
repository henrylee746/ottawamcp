import Link from 'next/link';
import type { ReactNode } from 'react';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { ThemeToggle } from './theme-toggle.tsx';

/** The top of the departures and routes pages. `path` is this page's address without the language. */
export function BoardBar({ language, path, children }: { language: Language; path: string; children: ReactNode }) {
  const copy = COPY[language];
  const other = language === 'en' ? 'fr' : 'en';
  return (
    <header className="board-bar">
      <Link className="language board-back" href={`/${language}`}>
        <span aria-hidden="true">←</span>
        <span>{copy.backToPlanner}</span>
      </Link>
      {children}
      <div className="header-controls">
        <ThemeToggle />
        <Link className="language" href={`/${other}${path}`} hrefLang={other} lang={other}>
          {copy.otherLanguage}
        </Link>
      </div>
    </header>
  );
}
