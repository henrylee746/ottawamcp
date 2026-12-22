import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { RouteDay } from '../../../src/components/route-day.tsx';
import { RouteSearch } from '../../../src/components/route-search.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { ThemeToggle } from '../../../src/components/theme-toggle.tsx';
import { COPY } from '../../../src/copy.ts';
import { isLanguage, type Language } from '../../../src/language.ts';
import { readServiceDate } from '../../../src/schedule-date.ts';
import '../departures/departures.css';
import '../schedules.css';

const DEFAULT_ROUTE = '7';

type Param = string | string[] | undefined;
type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ route?: Param; agency?: Param; date?: Param }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: COPY[lang].routesTitle, description: COPY[lang].routesDescription };
}

function first(value: Param): string | null {
  const text = Array.isArray(value) ? value[0] : value;
  const trimmed = text?.trim();
  return trimmed ? trimmed : null;
}

export default async function Page({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const language: Language = lang;
  const copy = COPY[language];
  const other: Language = language === 'en' ? 'fr' : 'en';
  const query = await searchParams;
  const route = first(query.route);
  const agency = first(query.agency) === 'sto' ? 'sto' : 'oc-transpo';
  const date = readServiceDate(query.date);
  if (route === null) redirect(`/${language}/routes?route=${DEFAULT_ROUTE}${date ? `&date=${date}` : ''}`);
  const kept = new URLSearchParams({ route });
  if (agency === 'sto') kept.set('agency', 'sto');
  if (date) kept.set('date', date);
  return (
    <div className="board-page">
      <header className="board-bar">
        <Link className="language board-back" href={`/${language}`}>
          <span aria-hidden="true">←</span>
          <span>{copy.backToPlanner}</span>
        </Link>
        <RouteSearch language={language} route={route} agency={agency} date={date} />
        <div className="header-controls">
          <ThemeToggle />
          <Link className="language" href={`/${other}/routes?${kept}`} hrefLang={other} lang={other}>
            {copy.otherLanguage}
          </Link>
        </div>
      </header>
      <RouteDay language={language} route={route} agency={agency} date={date} />
      <SiteNote />
    </div>
  );
}
