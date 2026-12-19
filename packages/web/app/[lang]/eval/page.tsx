import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { EvalDashboard } from '../../../src/components/eval-dashboard.tsx';
import { EVAL_COPY } from '../../../src/eval-copy.ts';
import { buildEvalReports } from '../../../src/eval-report.ts';
import { isLanguage, LANGUAGES } from '../../../src/language.ts';
import '../mcp/mcp-guide.css';
import './eval.css';

// The results are committed files, so the page is built once with them.
export const dynamic = 'force-static';

type Props = { params: Promise<{ lang: string }> };

export function generateStaticParams() {
  return LANGUAGES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: EVAL_COPY[lang].title, description: EVAL_COPY[lang].description };
}

/** The web package runs from packages/web, next to packages/eval. */
function loadReports() {
  const root = join(process.cwd(), '..', 'eval');
  const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
  const resultsDir = join(root, 'results');
  const runs = readdirSync(resultsDir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => read(join(resultsDir, name)));
  return buildEvalReports(read(join(root, 'questions.json')), runs);
}

export default async function Page({ params }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  return <EvalDashboard reports={loadReports()} language={lang} />;
}
