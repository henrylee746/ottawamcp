import { type ReliabilityGridResult, reliabilityGridInput } from '@ottawamcp/server';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { GuidePage } from '../../../src/components/guide-page.tsx';
import { Problem } from '../../../src/components/problem.tsx';
import { ReliabilityExplorer, ReliabilityLanguageLink, type StopFailure } from '../../../src/components/reliability-explorer.tsx';
import { COPY } from '../../../src/copy.ts';
import { isLanguage, type Language } from '../../../src/language.ts';
import { RELIABILITY_COPY } from '../../../src/reliability-copy.ts';
import { type RecordingBanner, recordingBannerState } from '../../../src/reliability-view.ts';
import type { ToolFailure } from '../../../src/tools/caller.ts';
import { toolFailure } from '../../../src/tools/reliability-grid.ts';
import { sharedReliabilityGrid, sharedReliabilityRoutes } from '../../../src/tools/shared.ts';
import '../mcp/mcp-guide.css';
import './reliability.css';

// The history grows as buses run, so every visit reads it.
export const dynamic = 'force-dynamic';

const DEFAULT_ROUTE = '7';

type Param = string | string[] | undefined;
type Props = { params: Promise<{ lang: string }>; searchParams: Promise<{ route?: Param; stop?: Param }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { lang } = await params;
  if (!isLanguage(lang)) return {};
  return { title: RELIABILITY_COPY[lang].title, description: RELIABILITY_COPY[lang].description };
}

const first = (value: Param) => (Array.isArray(value) ? value[0] : value);

type InitialView = { grid: ReliabilityGridResult | null; failure: ToolFailure | null; stopFailure: StopFailure | null };

/** The grid for the stop when it has one on this route, else for the whole route with the reason the stop was dropped. */
async function loadInitialView(route: string, stop: string | null): Promise<InitialView> {
  let stopFailure: StopFailure | null = null;
  if (stop !== null) {
    try {
      return { grid: await sharedReliabilityGrid(reliabilityGridInput.parse({ route, stop_code: stop })), failure: null, stopFailure };
    } catch (error) {
      stopFailure = { stop, code: toolFailure(error).code };
    }
  }
  try {
    return { grid: await sharedReliabilityGrid(reliabilityGridInput.parse({ route })), failure: null, stopFailure };
  } catch (error) {
    return { grid: null, failure: toolFailure(error), stopFailure };
  }
}

function Banner({ banner, language }: { banner: RecordingBanner; language: Language }) {
  const copy = RELIABILITY_COPY[language];
  if (banner.kind === 'error') return <p className="reliability-banner" role="status">{copy.historyUnreadable}</p>;
  if (banner.kind === 'empty') return <p className="reliability-banner" role="status">{copy.bannerEmpty}</p>;
  const date = new Date(banner.since).toLocaleDateString(`${language}-CA`, { dateStyle: 'long', timeZone: 'America/Toronto' });
  return (
    <div className="reliability-banner">
      <p>{copy.bannerActive(date, Math.floor(banner.days))}</p>
      <p>{copy.bannerCaveat}</p>
    </div>
  );
}

export default async function Page({ params, searchParams }: Props) {
  const { lang } = await params;
  if (!isLanguage(lang)) notFound();
  const language: Language = lang;
  const copy = RELIABILITY_COPY[language];
  const query = await searchParams;

  const frame = (content: ReactNode) => (
    <GuidePage
      className="reliability"
      navLabel={copy.navLabel}
      backHref={`/${language}`}
      backLabel={COPY[language].backToPlanner}
      languageSwitch={<ReliabilityLanguageLink language={language} />}
      title={copy.title}
      intro={copy.intro}
    >
      {content}
    </GuidePage>
  );

  let routes;
  try {
    routes = await sharedReliabilityRoutes();
  } catch (error) {
    return frame(<Problem error={toolFailure(error)} />);
  }
  const banner = recordingBannerState(routes.recording, routes.problem);
  const wanted = first(query.route);
  const route = [wanted, DEFAULT_ROUTE].find((candidate) => routes.routes.some((option) => option.route === candidate)) ?? routes.routes[0]?.route;
  if (banner.kind !== 'active' || route === undefined) {
    return frame(
      <>
        <Banner banner={banner} language={language} />
        {banner.kind === 'active' && <p className="note">{copy.noRoutes}</p>}
      </>,
    );
  }

  const stop = first(query.stop);
  const initial = await loadInitialView(route, stop !== undefined && /^\d{4}$/.test(stop) ? stop : null);
  if (initial.grid?.problem) {
    return frame(<p className="reliability-banner" role="status">{copy.historyUnreadable}</p>);
  }
  return frame(
    <>
      <Banner banner={banner} language={language} />
      <ReliabilityExplorer
        language={language}
        routes={routes.routes}
        initialRoute={route}
        initialGrid={initial.grid}
        initialFailure={initial.failure}
        initialStopFailure={initial.stopFailure}
      />
    </>,
  );
}
