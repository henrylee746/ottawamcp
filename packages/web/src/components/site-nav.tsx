'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { DEFAULT_ROUTE, DEFAULT_STOP } from '../default-views.ts';
import { useCopy } from './locale.tsx';

const icon = (paths: ReactNode) => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {paths}
  </svg>
);

const PLAN_ICON = icon(<path d="M12 21.5s-6.5-6-6.5-11.5a6.5 6.5 0 0 1 13 0c0 5.5-6.5 11.5-6.5 11.5zM12 12.25a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5z" />);
const DEPARTURES_ICON = icon(<path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3.5 2" />);
const ROUTES_ICON = icon(<path d="M6 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM8.5 18.5H16a3.25 3.25 0 0 0 0-6.5H8a3.25 3.25 0 0 1 0-6.5h7.5" />);
const RELIABILITY_ICON = icon(<path d="M4 20.5h16M6.5 17v-6M12 17V4.5M17.5 17V8.5" />);
const AI_ICON = icon(<path d="M10 4.5l1.8 4.7 4.7 1.8-4.7 1.8L10 17.5l-1.8-4.7L3.5 11l4.7-1.8zM18 15l.9 2.1 2.1.9-2.1.9L18 21l-.9-2.1L15 18l2.1-.9z" />);

/** The main pages: a bar along the bottom of a phone, a rail down the side of a wide screen. */
export function SiteNav() {
  const { language, copy } = useCopy();
  const pathname = usePathname();
  const home = `/${language}`;
  // Where the planner was left, so that coming back to its tab keeps the trip.
  const [left, setLeft] = useState(home);
  const plan = left.split('?')[0] === home ? left : home;

  const tabs: { path: string; href?: string; label: string; mark: ReactNode; within?: string[]; readsNoData?: true }[] = [
    { path: home, href: plan, label: copy.navPlan, mark: PLAN_ICON },
    { path: `${home}/departures`, href: `${home}/departures?stop=${DEFAULT_STOP}`, label: copy.departuresLink, mark: DEPARTURES_ICON, readsNoData: true },
    { path: `${home}/routes`, href: `${home}/routes?route=${DEFAULT_ROUTE}`, label: copy.routesLink, mark: ROUTES_ICON, readsNoData: true },
    { path: `${home}/reliability`, label: copy.reliabilityLink, mark: RELIABILITY_ICON },
    { path: `${home}/mcp`, label: copy.navAi, mark: AI_ICON, readsNoData: true, within: [`${home}/playground`, `${home}/eval`] },
  ];

  return (
    <nav className="site-nav" aria-label={copy.headerNav}>
      {tabs.map(({ path, href = path, label, mark, within, readsNoData }) => (
        <Link
          key={path}
          href={href}
          prefetch={readsNoData ?? null}
          aria-current={pathname === path ? 'page' : within?.includes(pathname) ? 'true' : undefined}
          onNavigate={(event) => {
            // The open page's own tab does nothing, rather than dropping the trip, stop or route on screen.
            if (pathname === path) event.preventDefault();
            else if (pathname === home) setLeft(`${home}${window.location.search}`);
          }}
        >
          <span className="site-nav-mark">{mark}</span>
          <span>{label}</span>
        </Link>
      ))}
    </nav>
  );
}
