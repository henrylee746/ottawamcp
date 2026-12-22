import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { StopBoard } from '../../../src/components/stop-board.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { StopDay } from '../../../src/components/stop-day.tsx';
import { StopSearch } from '../../../src/components/stop-search.tsx';
import { ThemeToggle } from '../../../src/components/theme-toggle.tsx';
import { COPY } from '../../../src/copy.ts';
import { isLanguage, type Language } from '../../../src/language.ts';
import { readServiceDate } from '../../../src/schedule-date.ts';
import './departures.css';
import '../schedules.css';

const DEFAULT_STOP = '3009';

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
  if (stop === null) redirect(`/${language}/departures?stop=${DEFAULT_STOP}`);
  const wholeDay = first(asked.view) === 'day';
  const date = readServiceDate(first(asked.date));
  const dayQuery = `?stop=${stop}&view=day${date ? `&date=${date}` : ''}`;
  const query = wholeDay ? dayQuery : `?stop=${stop}`;
  const upcoming = `/${language}/departures?stop=${stop}`;
  const day = `/${language}/departures${dayQuery}`;
  return (
    <div className="board-page">
      <header className="board-bar">
        <Link className="language board-back" href={`/${language}`}>
          <span aria-hidden="true">←</span>
          <span>{copy.backToPlanner}</span>
        </Link>
        <StopSearch language={language} stop={stop} />
        <div className="header-controls">
          <ThemeToggle />
          <Link className="language" href={`/${other}/departures${query}`} hrefLang={other} lang={other}>
            {copy.otherLanguage}
          </Link>
        </div>
      </header>
      <nav className="board-views" aria-label={copy.departures}>
        <Link href={upcoming} aria-current={wholeDay ? undefined : 'page'}>
          {copy.upcomingView}
        </Link>
        <Link href={day} aria-current={wholeDay ? 'page' : undefined}>
          {copy.wholeDayView}
        </Link>
      </nav>
      {wholeDay ? <StopDay language={language} stop={stop} date={date} /> : <StopBoard language={language} stop={stop} />}
      <SiteNote />
    </div>
  );
}
