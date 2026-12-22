export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'ottawamcp-theme';

export const THEME_COLORS: Record<Theme, string> = {
  light: '#F7F7F8',
  dark: '#0A0A0A',
};

export const MAP_STYLES: Record<Theme, string> = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

export function parseTheme(value: string | null | undefined): Theme | null {
  return value === 'light' || value === 'dark' ? value : null;
}

export function resolveTheme(stored: string | null | undefined, prefersDark: boolean): Theme {
  return parseTheme(stored) ?? (prefersDark ? 'dark' : 'light');
}

export function nextTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}

export function mapStyleUrl(theme: Theme): string {
  return MAP_STYLES[theme];
}

export function blankMapStyle(theme: Theme) {
  return {
    version: 8 as const,
    sources: {},
    layers: [
      {
        id: 'ground',
        type: 'background' as const,
        paint: { 'background-color': theme === 'dark' ? '#0A0A0A' : '#F2F2F2' },
      },
    ],
  };
}

export function themeInitScript(): string {
  const key = JSON.stringify(THEME_STORAGE_KEY);
  const colors = JSON.stringify(THEME_COLORS);
  return `try{var v=null;try{v=localStorage.getItem(${key});}catch(e){}var t=v==='light'||v==='dark'?v:window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';var d=document.documentElement;d.dataset.theme=t;d.style.colorScheme=t;var c=${colors}[t];document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.setAttribute('content',c);});}catch(e){}`;
}
