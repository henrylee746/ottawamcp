/** A service day from the address bar, or null when it is missing or not YYYY-MM-DD. */
export function readServiceDate(value: string | string[] | undefined): string | null {
  const text = Array.isArray(value) ? value[0] : value;
  return text !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

/** "08:05", or "8 h 05" in French. */
export function clockHm(hm: string, language: 'en' | 'fr'): string {
  const hour = hm.slice(0, 2);
  const minute = hm.slice(3, 5);
  return language === 'fr' ? `${Number(hour)}\u00a0h\u00a0${minute}` : `${hour}:${minute}`;
}
