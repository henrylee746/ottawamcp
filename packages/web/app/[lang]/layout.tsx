import type { Metadata, Viewport } from 'next';
import { Overpass } from 'next/font/google';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { LanguageProvider } from '../../src/components/locale.tsx';
import { COPY } from '../../src/copy.ts';
import { isLanguage } from '../../src/language.ts';
import 'react-day-picker/style.css';
import './styles.css';

const overpass = Overpass({ subsets: ['latin'], variable: '--overpass' });

type Props = { params: Promise<{ lang: string }> };

export const viewport: Viewport = { themeColor: '#E9EEF3', colorScheme: 'light' };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: COPY[lang].title, description: COPY[lang].description };
}

export default async function Layout({ params, children }: Props & { children: ReactNode }) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  return (
    <html lang={`${lang}-CA`} className={overpass.variable}>
      <body>
        <LanguageProvider language={lang}>{children}</LanguageProvider>
      </body>
    </html>
  );
}
