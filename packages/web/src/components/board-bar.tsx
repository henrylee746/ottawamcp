import Link from 'next/link';
import type { ReactNode } from 'react';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { ThemeToggle } from './theme-toggle.tsx';

export function BoardBar({ language, path, children }: { language: Language; path: string; children: ReactNode }) {
  const copy = COPY[language];
  const other = language === 'en' ? 'fr' : 'en';
  return (
    <header className="board-bar">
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
