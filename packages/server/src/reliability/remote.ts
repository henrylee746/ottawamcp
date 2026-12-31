export const DEFAULT_RELIABILITY_URL = 'https://ottawatransportmcp.xyz';

/** Hosted history URL for a stdio server with no history of its own. `0`, `off` or empty turns the fetch off. */
export function reliabilityRemoteUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const value = env['OTTAWA_RELIABILITY_URL'];
  if (value === undefined) return DEFAULT_RELIABILITY_URL;
  const trimmed = value.trim();
  if (trimmed === '' || trimmed === '0' || trimmed === 'off') return null;
  return trimmed.replace(/\/$/, '');
}

export function remoteReliabilityUrl(
  base: string,
  input: { agency?: string | undefined; route: string; stop_code?: string | undefined; hour?: number | undefined; time?: string | undefined; day_type?: string | undefined; language?: string | undefined },
): string {
  const url = new URL('api/reliability', `${base.replace(/\/+$/, '')}/`);
  if (input.agency !== undefined) url.searchParams.set('agency', input.agency);
  url.searchParams.set('route', input.route);
  if (input.stop_code !== undefined) url.searchParams.set('stop_code', input.stop_code);
  if (input.hour !== undefined) url.searchParams.set('hour', String(input.hour));
  if (input.time !== undefined) url.searchParams.set('time', input.time);
  if (input.day_type !== undefined) url.searchParams.set('day_type', input.day_type);
  if (input.language === 'fr') url.searchParams.set('language', 'fr');
  return url.toString();
}

export async function fetchRemoteReliability(
  base: string,
  input: { agency?: string | undefined; route: string; stop_code?: string | undefined; hour?: number | undefined; time?: string | undefined; day_type?: string | undefined; language?: string | undefined },
  fetchJson: (url: string) => Promise<unknown> = async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.json();
  },
): Promise<unknown> {
  return fetchJson(remoteReliabilityUrl(base, input));
}
