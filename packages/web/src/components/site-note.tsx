'use client';

import { useCopy } from './locale.tsx';

export const LICENCE_URL = 'https://ottawa.ca/en/city-hall/get-know-your-city/open-data/open-data-licence-version-20';

/** The data credit and the unofficial notice, for pages that have no planner footer. */
export function SiteNote() {
  const { copy } = useCopy();
  return (
    <p className="credits">
      {copy.credits.data} <a href={LICENCE_URL}>{copy.credits.licence}</a>. {copy.credits.disclaimer}
    </p>
  );
}
