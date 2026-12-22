import type { ReactNode } from 'react';
import { ThemeToggle } from './theme-toggle.tsx';

/** The theme and language controls, as one pill in the top-right corner of every page. */
export function PageControls({ children }: { children: ReactNode }) {
  return (
    <div className="page-controls">
      <ThemeToggle />
      {children}
    </div>
  );
}

/** A page with no map behind the controls gives them a row of their own, above everything else. */
export function TopBar({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <header className={className ? `top-bar ${className}` : 'top-bar'}>
      <PageControls>{children}</PageControls>
    </header>
  );
}
