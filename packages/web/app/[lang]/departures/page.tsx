import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { StopBoard } from '../../../src/components/stop-board.tsx';
import { COPY } from '../../../src/copy.ts';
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
      <header className="board-bar">
        <Link href={`/${language}`}>{copy.backToPlanner}</Link>
        <form action={`/${language}/departures`}>
          <label>
            {copy.stopCode}
            <input name="stop" inputMode="numeric" pattern="[0-9]{4}" required defaultValue={stop ?? ''} autoComplete="off" />
          </label>
          <button type="submit">{copy.showStop}</button>
        </form>
        <Link href={`/${other}/departures${query}`} hrefLang={other} lang={other}>
          {copy.otherLanguage}
        </Link>
      </header>
      {stop ? <StopBoard language={language} stop={stop} /> : <p className="board-prompt">{copy.departuresDescription}</p>}
    </div>
  );
}
