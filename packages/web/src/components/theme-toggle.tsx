'use client';

import { useCopy } from './locale.tsx';
import { useTheme } from './theme.tsx';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const { copy } = useCopy();
  const label = theme === 'dark' ? copy.themeToggle.toLight : copy.themeToggle.toDark;

  return (
    <button type="button" className="theme-toggle" aria-label={label} title={label} suppressHydrationWarning onClick={toggleTheme}>
      <svg className="theme-icon theme-icon-sun" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>
      <svg className="theme-icon theme-icon-moon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </svg>
    </button>
  );
}
