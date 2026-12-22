import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { BoardBar } from '../../../src/components/board-bar.tsx';
import { StopBoard } from '../../../src/components/stop-board.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { StopDay } from '../../../src/components/stop-day.tsx';
import { StopSearch } from '../../../src/components/stop-search.tsx';
import { COPY } from '../../../src/copy.ts';
import { firstParam, isLanguage, type Language, type Param, stopCodeParam } from '../../../src/language.ts';
import { readServiceDate } from '../../../src/schedule-date.ts';
import './departures.css';
import '../schedules.css';

const DEFAULT_STOP = '3009';

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ stop?: Param; view?: Param; date?: Param }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: COPY[lang].departuresTitle, description: COPY[lang].departuresDescription };
}

export default async function Page({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const language: Language = lang;
  const copy = COPY[language];
  const asked = await searchParams;
  const stop = stopCodeParam(asked.stop);
  if (stop === null) redirect(`/${language}/departures?stop=${DEFAULT_STOP}`);
  const wholeDay = firstParam(asked.view) === 'day';
  const date = readServiceDate(firstParam(asked.date));
  const dayQuery = `?stop=${stop}&view=day${date ? `&date=${date}` : ''}`;
  const query = wholeDay ? dayQuery : `?stop=${stop}`;
  const upcoming = `/${language}/departures?stop=${stop}`;
  const day = `/${language}/departures${dayQuery}`;
  return (
    <div className="board-page">
      <BoardBar language={language} path={`/departures${query}`}>
        <StopSearch language={language} stop={stop} />
      </BoardBar>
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
