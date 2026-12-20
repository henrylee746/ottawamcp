import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StopBoard } from '../../../src/components/stop-board.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { StopSearch } from '../../../src/components/stop-search.tsx';
import { COPY } from '../../../src/copy.ts';
import { SUGGESTED_STOPS } from '../../../src/departures-board.ts';
import { isLanguage, type Language } from '../../../src/language.ts';
import './departures.css';

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ stop?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: COPY[lang].departuresTitle, description: COPY[lang].departuresDescription };
}

function stopCode(value: string | string[] | undefined): string | null {
  const code = Array.isArray(value) ? value[0] : value;
  return code !== undefined && /^\d{4}$/.test(code) ? code : null;
}

export default async function Page({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const language: Language = lang;
  const copy = COPY[language];
  const other: Language = language === 'en' ? 'fr' : 'en';
  const stop = stopCode((await searchParams).stop);
  const query = stop ? `?stop=${stop}` : '';
  return (
    <div className="board-page">
      <header className={stop ? 'board-bar' : 'board-bar board-bar-empty'}>
        <Link className="language board-back" href={`/${language}`}>
          <span aria-hidden="true">←</span>
          <span>{copy.backToPlanner}</span>
        </Link>
        {stop && <StopSearch language={language} stop={stop} />}
        <Link className="language" href={`/${other}/departures${query}`} hrefLang={other} lang={other}>
          {copy.otherLanguage}
        </Link>
      </header>
      {stop ? (
        <StopBoard language={language} stop={stop} />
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
