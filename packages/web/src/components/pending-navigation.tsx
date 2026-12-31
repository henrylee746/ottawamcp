'use client';

import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { useCopy } from './locale.tsx';

/** `loading.tsx` does not show when only the query changes. */
export function usePendingPush() {
  const router = useRouter();
  const { copy } = useCopy();
  const [pending, startTransition] = useTransition();
  return {
    push: (href: string) => startTransition(() => router.push(href)),
    spinner: (
      <span className="pending-navigation" role="status">
        {pending && (
          <>
            <span className="route-loading-ring" aria-hidden="true" />
            <span className="visually-hidden">{copy.loadingPage}</span>
          </>
        )}
      </span>
    ),
  };
}
