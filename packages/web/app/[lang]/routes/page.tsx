import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { BoardBar } from '../../../src/components/board-bar.tsx';
import { RouteDay } from '../../../src/components/route-day.tsx';
import { RouteSearch } from '../../../src/components/route-search.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { COPY } from '../../../src/copy.ts';
import { firstParam, isLanguage, type Language, type Param } from '../../../src/language.ts';
import { readServiceDate } from '../../../src/schedule-date.ts';
import '../departures/departures.css';
import '../schedules.css';

const DEFAULT_ROUTE = '7';

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ route?: Param; agency?: Param; date?: Param }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: COPY[lang].routesTitle, description: COPY[lang].routesDescription };
}

const trimmed = (value: Param) => firstParam(value)?.trim() || null;

export default async function Page({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const language: Language = lang;
  const query = await searchParams;
  const route = trimmed(query.route);
  const agency = trimmed(query.agency) === 'sto' ? 'sto' : 'oc-transpo';
  const date = readServiceDate(query.date);
  if (route === null) redirect(`/${language}/routes?route=${DEFAULT_ROUTE}${date ? `&date=${date}` : ''}`);
  const kept = new URLSearchParams({ route });
  if (agency === 'sto') kept.set('agency', 'sto');
  if (date) kept.set('date', date);
  return (
    <div className="board-page">
      <BoardBar language={language} path={`/routes?${kept}`}>
        <RouteSearch language={language} route={route} agency={agency} date={date} />
      </BoardBar>
      <RouteDay language={language} route={route} agency={agency} date={date} />
      <SiteNote />
    </div>
  );
}
