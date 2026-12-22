import type { Metadata, Viewport } from 'next';
import { Geist_Mono, Inter } from 'next/font/google';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { LanguageProvider } from '../../src/components/locale.tsx';
import { SiteNav } from '../../src/components/site-nav.tsx';
import { ThemeProvider } from '../../src/components/theme.tsx';
import { COPY } from '../../src/copy.ts';
import { isLanguage } from '../../src/language.ts';
import { THEME_COLORS, themeInitScript } from '../../src/theme.ts';
import 'react-day-picker/style.css';
import './styles.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-mono' });

type Props = { params: Promise<{ lang: string }> };

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLORS.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLORS.dark },
  ],
  colorScheme: 'light dark',
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: COPY[lang].title, description: COPY[lang].description };
}

export default async function Layout({ params, children }: Props & { children: ReactNode }) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  return (
    <html lang={`${lang}-CA`} className={`${inter.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript() }} />
      </head>
      <body>
        <LanguageProvider language={lang}>
          <ThemeProvider>
            {children}
            <SiteNav />
          </ThemeProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
