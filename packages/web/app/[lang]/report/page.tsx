import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { sanitizePagePath } from '../../../src/bug-report.ts';
import { isBugReportTokenConfigured } from '../../../src/bug-report-submit.ts';
import { BUG_REPORT_COPY } from '../../../src/bug-report-copy.ts';
import { BugReportForm } from '../../../src/components/bug-report-form.tsx';
import { GuidePage, LanguageLink } from '../../../src/components/guide-page.tsx';
import { firstParam, isLanguage, type Param } from '../../../src/language.ts';
import '../mcp/mcp-guide.css';
import './report.css';

// Depends on whether GITHUB_ISSUES_TOKEN is configured at runtime and the ?from= query param.
export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ from?: Param }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: BUG_REPORT_COPY[lang].title, description: BUG_REPORT_COPY[lang].description };
}

export default async function Page({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const copy = BUG_REPORT_COPY[lang];
  const asked = await searchParams;
  const from = sanitizePagePath(firstParam(asked.from));
  const query = from ? `?from=${encodeURIComponent(from)}` : '';
  const directEnabled = isBugReportTokenConfigured();

  return (
    <GuidePage
      className="report-page"
      navLabel={copy.navLabel}
      backHref={`/${lang}`}
      backLabel={copy.backToPlanner}
      languageSwitch={<LanguageLink language={lang} path={`/report${query}`} label={copy.otherLanguage} />}
      title={copy.title}
      intro={copy.intro}
    >
      <BugReportForm language={lang} initialPage={from} directEnabled={directEnabled} />
    </GuidePage>
  );
}
