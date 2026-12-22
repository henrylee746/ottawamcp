'use client';

import { type RefObject, useEffect } from 'react';

/** Opens a drawer for the length of a print, because a closed one does not print. */
export function useOpenWhilePrinting(ref: RefObject<HTMLDetailsElement | null>) {
  useEffect(() => {
    let wasOpen = false;
    const open = () => {
      const drawer = ref.current;
      if (!drawer) return;
      wasOpen = drawer.open;
      drawer.open = true;
    };
    const restore = () => {
      if (ref.current) ref.current.open = wasOpen;
    };
    window.addEventListener('beforeprint', open);
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('beforeprint', open);
      window.removeEventListener('afterprint', restore);
    };
  }, [ref]);
}
