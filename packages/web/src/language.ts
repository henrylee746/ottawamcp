export const LANGUAGES = ['en', 'fr'] as const;
export type Language = (typeof LANGUAGES)[number];

export type Param = string | string[] | undefined;

export const firstParam = (value: Param): string | undefined => (Array.isArray(value) ? value[0] : value);

export function stopCodeParam(value: Param): string | null {
  const code = firstParam(value);
  return code !== undefined && /^\d{4}$/.test(code) ? code : null;
}

export function isLanguage(value: string): value is Language {
  return value === 'en' || value === 'fr';
}
