import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { FeedStatusBar } from '../../../src/components/feed-status-bar.tsx';
import { GuidePage, LanguageLink } from '../../../src/components/guide-page.tsx';
import { Playground } from '../../../src/components/playground.tsx';
import { isLanguage, LANGUAGES } from '../../../src/language.ts';
import { buildMcpGuide } from '../../../src/mcp-guide.ts';
import { PLAYGROUND_COPY } from '../../../src/playground-copy.ts';
import { playgroundTools } from '../../../src/playground-tools.ts';
import type { ToolName } from '../../../src/tools/caller.ts';
import '../mcp/mcp-guide.css';
import './playground.css';

export const dynamic = 'force-static';

type Props = { params: Promise<{ lang: string }> };

export function generateStaticParams() {
  return LANGUAGES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: PLAYGROUND_COPY[lang].title, description: PLAYGROUND_COPY[lang].description };
}

export default async function Page({ params }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const copy = PLAYGROUND_COPY[lang];
  const docs = buildMcpGuide(lang, { url: '', isLocalhost: true }).tools.map(({ name, summary }) => ({ name: name as ToolName, summary }));
  return (
    <GuidePage
      className="playground-page"
      back={{ href: `/${lang}/mcp`, label: copy.backToGuide, navLabel: copy.navLabel }}
      languageSwitch={<LanguageLink language={lang} path="/playground" label={copy.otherLanguage} />}
      title={copy.title}
      intro={copy.intro}
    >
      <section className="guide-section" aria-labelledby="playground-status">
        <h2 id="playground-status">{copy.statusHeading}</h2>
        <FeedStatusBar open />
      </section>
      <section className="guide-section" aria-labelledby="playground-tools">
        <h2 id="playground-tools">{copy.toolsHeading}</h2>
        <Playground tools={playgroundTools()} docs={docs} />
      </section>
    </GuidePage>
  );
}
