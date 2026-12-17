'use client';

import { createContext, type ReactNode, useContext } from 'react';
import { COPY } from '../copy.ts';
import type { Language } from '../language.ts';

const LanguageContext = createContext<Language>('en');

export function LanguageProvider({ language, children }: { language: Language; children: ReactNode }) {
  return <LanguageContext value={language}>{children}</LanguageContext>;
}

export function useCopy() {
  const language = useContext(LanguageContext);
  return { language, copy: COPY[language] };
}
