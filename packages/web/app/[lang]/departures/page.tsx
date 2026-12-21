import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StopBoard } from '../../../src/components/stop-board.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { StopDay } from '../../../src/components/stop-day.tsx';
import { StopSearch } from '../../../src/components/stop-search.tsx';
import { ThemeToggle } from '../../../src/components/theme-toggle.tsx';
import { COPY } from '../../../src/copy.ts';
import { SUGGESTED_STOPS } from '../../../src/departures-board.ts';
import { isLanguage, type Language } from '../../../src/language.ts';
import { readServiceDate } from '../../../src/schedule-date.ts';
import './departures.css';
import '../schedules.css';

type Param = string | string[] | undefined;
type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ stop?: Param; view?: Param; date?: Param }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: COPY[lang].departuresTitle, description: COPY[lang].departuresDescription };
}

function first(value: Param): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function stopCode(value: Param): string | null {
  const code = first(value);
  return code !== undefined && /^\d{4}$/.test(code) ? code : null;
}

export default async function Page({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const language: Language = lang;
  const copy = COPY[language];
  const other: Language = language === 'en' ? 'fr' : 'en';
  const asked = await searchParams;
  const stop = stopCode(asked.stop);
  const wholeDay = stop !== null && first(asked.view) === 'day';
  const date = readServiceDate(first(asked.date));
  const query = stop ? `?stop=${stop}${wholeDay ? `&view=day${date ? `&date=${date}` : ''}` : ''}` : '';
  const upcoming = stop ? `/${language}/departures?stop=${stop}` : `/${language}/departures`;
  const day = stop ? `/${language}/departures?stop=${stop}&view=day${date ? `&date=${date}` : ''}` : upcoming;
  return (
    <div className="board-page">
      <header className={stop ? 'board-bar' : 'board-bar board-bar-empty'}>
        <Link className="language board-back" href={`/${language}`}>
          <span aria-hidden="true">←</span>
          <span>{copy.backToPlanner}</span>
        </Link>
        {stop && <StopSearch language={language} stop={stop} />}
        <div className="header-controls">
          <ThemeToggle />
          <Link className="language" href={`/${other}/departures${query}`} hrefLang={other} lang={other}>
            {copy.otherLanguage}
          </Link>
        </div>
      </header>
      {stop ? (
        <>
          <nav className="board-views" aria-label={copy.departures}>
            <Link href={upcoming} aria-current={wholeDay ? undefined : 'page'}>
              {copy.upcomingView}
            </Link>
            <Link href={day} aria-current={wholeDay ? 'page' : undefined}>
              {copy.wholeDayView}
            </Link>
          </nav>
          {wholeDay ? <StopDay language={language} stop={stop} date={date} /> : <StopBoard language={language} stop={stop} />}
        </>
      ) : (
        <main className="board-empty">
          <div className="board-empty-card">
            <div className="board-empty-head">
              <h1>{copy.departuresTitle}</h1>
              <p className="quiet board-empty-lead">{copy.departuresLead}</p>
            </div>
            <StopSearch language={language} stop={null} placeholder={copy.stopCodePlaceholder} />
            <section className="board-suggestions" aria-labelledby="suggested-stops-heading">
              <h2 id="suggested-stops-heading">{copy.suggestedStopsHeading}</h2>
              <ul className="stop-chips">
                {SUGGESTED_STOPS.map((item) => (
                  <li key={item.code}>
                    <Link className="stop-chip" href={`/${language}/departures?stop=${item.code}`}>
                      <span className="stop-chip-code">{item.code}</span>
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
