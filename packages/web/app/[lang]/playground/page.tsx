import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { FeedStatusBar } from '../../../src/components/feed-status-bar.tsx';
import { Playground } from '../../../src/components/playground.tsx';
import { SiteNote } from '../../../src/components/site-note.tsx';
import { isLanguage } from '../../../src/language.ts';
import { buildMcpGuide } from '../../../src/mcp-guide.ts';
import { PLAYGROUND_COPY } from '../../../src/playground-copy.ts';
import { playgroundTools } from '../../../src/playground-tools.ts';
import type { ToolName } from '../../../src/tools/caller.ts';
import '../mcp/mcp-guide.css';
import './playground.css';

type Props = { params: Promise<{ lang: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: PLAYGROUND_COPY[lang].title, description: PLAYGROUND_COPY[lang].description };
}

export default async function Page({ params }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const copy = PLAYGROUND_COPY[lang];
  const other = lang === 'en' ? 'fr' : 'en';
  const docs = buildMcpGuide(lang, { url: '', isLocalhost: true }).tools.map(({ name, summary }) => ({ name: name as ToolName, summary }));
  return (
    <main className="guide playground-page">
      <header className="guide-head">
        <nav className="guide-nav" aria-label={copy.navLabel}>
          <Link className="language guide-back" href={`/${lang}/mcp`}>
            <span aria-hidden="true">←</span>
            <span>{copy.backToGuide}</span>
          </Link>
          <Link className="language" href={`/${other}/playground`} lang={other} replace prefetch={false}>
            {copy.otherLanguage}
          </Link>
        </nav>
      </header>
      <div className="guide-hero">
        <h1>{copy.title}</h1>
        <p className="guide-intro">{copy.intro}</p>
      </div>
      <section className="guide-section" aria-labelledby="playground-status">
        <h2 id="playground-status">{copy.statusHeading}</h2>
        <FeedStatusBar open />
      </section>
      <section className="guide-section" aria-labelledby="playground-tools">
        <h2 id="playground-tools">{copy.toolsHeading}</h2>
        <Playground tools={playgroundTools()} docs={docs} />
      </section>
      <SiteNote />
    </main>
  );
}
