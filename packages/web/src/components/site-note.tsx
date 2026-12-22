'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useCopy } from './locale.tsx';

export const LICENCE_URL = 'https://ottawa.ca/en/city-hall/get-know-your-city/open-data/open-data-licence-version-20';

const NCC_LICENCE_URL = {
  en: 'https://open.canada.ca/en/open-government-licence-canada',
  fr: 'https://ouvert.canada.ca/fr/licence-du-gouvernement-ouvert-canada',
} as const;

/** The credit the licence asks for with the NCC's Park and Cycle lots. */
export function NccCredit() {
  const { language, copy } = useCopy();
  return (
    <>
      {copy.credits.ncc} <a href={NCC_LICENCE_URL[language]}>{copy.credits.nccLicence}</a>.
    </>
  );
}

/** Links to the bug report form with the current path and query string attached when available. */
export function ReportBugLink({ className }: { className?: string }) {
  const { language, copy } = useCopy();
  const pathname = usePathname();
  const [from, setFrom] = useState<string | null>(null);

  useEffect(() => {
    setFrom(`${window.location.pathname}${window.location.search}`);
  }, [pathname]);

  if (pathname === `/${language}/report`) return null;
  const href = from ? `/${language}/report?from=${encodeURIComponent(from)}` : `/${language}/report`;
  return (
    <Link className={className} href={href}>
      {copy.reportBugLink}
    </Link>
  );
}

/** The data credit and the unofficial notice, for pages that have no planner footer. */
export function SiteNote() {
  const { language, copy } = useCopy();
  const pathname = usePathname();
  const showReport = pathname !== `/${language}/report`;
  return (
    <p className="credits">
      {copy.credits.data} <a href={LICENCE_URL}>{copy.credits.licence}</a>. {copy.credits.disclaimer}
      {showReport && (
        <>
          {' '}
          <ReportBugLink />
        </>
      )}
    </p>
  );
}
