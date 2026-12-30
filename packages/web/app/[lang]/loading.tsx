'use client';

import { useCopy } from '../../src/components/locale.tsx';

export default function Loading() {
  const { copy } = useCopy();
  return (
    <main className="route-loading" role="status">
      <span className="route-loading-ring" aria-hidden="true" />
      {copy.loadingPage}
    </main>
  );
}
