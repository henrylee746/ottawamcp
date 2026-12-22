import Link from 'next/link';
import type { ReactNode } from 'react';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';
import { TopBar } from './page-controls.tsx';

export function BoardBar({ language, path, children }: { language: Language; path: string; children: ReactNode }) {
  const copy = COPY[language];
  const other = language === 'en' ? 'fr' : 'en';
  return (
    <>
      <TopBar>
        <Link className="language" href={`/${other}${path}`} hrefLang={other} lang={other}>
          {copy.otherLanguage}
        </Link>
      </TopBar>
      <div className="board-bar">{children}</div>
    </>
  );
}
