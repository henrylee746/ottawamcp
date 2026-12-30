'use client';

import { useCopy } from './locale.tsx';

export function RouteLoading() {
  const { copy } = useCopy();
  return (
    <main className="route-loading" role="status">
      <span className="route-loading-ring" aria-hidden="true" />
      {copy.loadingPage}
    </main>
  );
}
