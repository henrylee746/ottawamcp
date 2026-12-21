import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RouteDay } from '../../../src/components/route-day.tsx';
import { RouteSearch } from '../../../src/components/route-search.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { ThemeToggle } from '../../../src/components/theme-toggle.tsx';
import { COPY } from '../../../src/copy.ts';
import { isLanguage, type Language } from '../../../src/language.ts';
import { readServiceDate } from '../../../src/schedule-date.ts';
import '../departures/departures.css';
import '../schedules.css';

type Param = string | string[] | undefined;
type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ route?: Param; agency?: Param; date?: Param }> };

const SUGGESTED_ROUTES = [
  { route: '7', name: { en: 'Carleton / St-Laurent', fr: 'Carleton / St-Laurent' } },
  { route: '75', name: { en: 'Barrhaven / Tunney’s', fr: 'Barrhaven / Tunney’s' } },
  { route: '1', name: { en: 'O-Train Line 1', fr: 'Ligne 1 de l’O-Train' } },
] as const;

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
  const kept = new URLSearchParams();
  if (route) kept.set('route', route);
  if (agency === 'sto') kept.set('agency', 'sto');
  if (date) kept.set('date', date);
  const search = kept.size > 0 ? `?${kept}` : '';
  return (
    <div className="board-page">
      <header className={route ? 'board-bar' : 'board-bar board-bar-empty'}>
        <Link className="language board-back" href={`/${language}`}>
          <span aria-hidden="true">←</span>
          <span>{copy.backToPlanner}</span>
        </Link>
        {route && <RouteSearch language={language} route={route} agency={agency} date={date} />}
        <div className="header-controls">
          <ThemeToggle />
          <Link className="language" href={`/${other}/routes${search}`} hrefLang={other} lang={other}>
            {copy.otherLanguage}
          </Link>
        </div>
      </header>
      {route ? (
        <RouteDay language={language} route={route} agency={agency} date={date} />
      ) : (
        <main className="board-empty">
          <div className="board-empty-card">
            <div className="board-empty-head">
              <h1>{copy.routesTitle}</h1>
              <p className="quiet board-empty-lead">{copy.routesLead}</p>
            </div>
            <RouteSearch language={language} route={null} agency="oc-transpo" date={null} />
            <section className="board-suggestions" aria-labelledby="suggested-routes-heading">
              <h2 id="suggested-routes-heading">{copy.suggestedRoutesHeading}</h2>
              <ul className="stop-chips">
                {SUGGESTED_ROUTES.map((item) => (
                  <li key={item.route}>
                    <Link className="stop-chip" href={`/${language}/routes?route=${item.route}`}>
                      <span className="stop-chip-code">{item.route}</span>
                      <span className="stop-chip-name">{item.name[language]}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </main>
      )}
      <SiteNote />
    </div>
  );
}
