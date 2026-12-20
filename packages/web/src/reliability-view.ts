import type { ReliabilityCellResult, ReliabilityGridResult, ReliabilityRoute } from '@ottawamcp/server';
import type { Language } from './language.ts';

export type ReliabilityAgency = ReliabilityRoute['agency'];

export type Recording = { readonly since: string | null; readonly days: number };

export type RecordingBanner =
  | { readonly kind: 'error'; readonly problem: string }
  | { readonly kind: 'empty' }
  | { readonly kind: 'active'; readonly since: string; readonly days: number };

/** What the page says about the history: unreadable, not started, or running since a date. Only `active` has figures to show. */
export function recordingBannerState(recording: Recording, problem: string | null): RecordingBanner {
  if (problem !== null) return { kind: 'error', problem };
  if (recording.since === null) return { kind: 'empty' };
  return { kind: 'active', since: recording.since, days: recording.days };
}

export type Tier = 'none' | 'high' | 'mid' | 'low' | 'poor';
export const TIERS: readonly Tier[] = ['high', 'mid', 'low', 'poor', 'none'];

/** The band of the on-time share a cell falls in, or `none` when it has no figure. */
export function onTimeTier(cell: ReliabilityCellResult): Tier {
  if (cell.status === 'insufficient_data') return 'none';
  if (cell.on_time_share >= 0.85) return 'high';
  if (cell.on_time_share >= 0.7) return 'mid';
  if (cell.on_time_share >= 0.5) return 'low';
  return 'poor';
}

/** "2 min late", "0.5 min early" or "0 min", and "2 min de retard", "0,5 min d'avance" in French. */
export function formatDelay(seconds: number, language: Language): string {
  const minutes = Math.round((Math.abs(seconds) / 60) * 10) / 10;
  if (minutes === 0) return '0 min';
  const amount = language === 'fr' ? String(minutes).replace('.', ',') : String(minutes);
  if (language === 'fr') return `${amount} min ${seconds < 0 ? "d'avance" : 'de retard'}`;
  return `${amount} min ${seconds < 0 ? 'early' : 'late'}`;
}

/** "82%", or "82 %" in French. Written out so the server and the browser agree on the spacing. */
export function formatPercent(share: number, language: Language): string {
  const percent = Math.round(share * 100);
  return language === 'fr' ? `${percent}\u00a0%` : `${percent}%`;
}

/** "08:00", or "8 h" in French. */
export function formatHour(hour: number, language: Language): string {
  return language === 'fr' ? `${hour} h` : `${String(hour).padStart(2, '0')}:00`;
}

/** "08:00 to 08:59", or "8 h à 8 h 59" in French. */
export function formatHourRange(hour: number, language: Language): string {
  return language === 'fr' ? `${hour} h à ${hour} h 59` : `${formatHour(hour, language)} to ${String(hour).padStart(2, '0')}:59`;
}

export type DayType = ReliabilityCellResult['day_type'];
export const DAY_TYPES: readonly DayType[] = ['weekday', 'saturday', 'sunday'];

export type CellKey = `${DayType}:${number}`;

export const cellKey = (cell: Pick<ReliabilityCellResult, 'day_type' | 'hour'>): CellKey => `${cell.day_type}:${cell.hour}`;

const MORNING_RUSH: CellKey = 'weekday:8';

/** The cell to show first: weekdays at 8 when it has figures, else the first cell that does, else weekdays at 8. */
export function defaultCellKey(grid: Pick<ReliabilityGridResult, 'cells'>): CellKey {
  const rush = grid.cells.find((cell) => cellKey(cell) === MORNING_RUSH);
  if (rush?.status === 'ok') return MORNING_RUSH;
  const first = grid.cells.find((cell) => cell.status === 'ok');
  return first ? cellKey(first) : MORNING_RUSH;
}

type FoundStop = { readonly stop_code: string; readonly routes: readonly { readonly route: string; readonly mode: string }[] };

/** The `find_stop` matches that `route` serves as a bus. */
export function filterStopsForRoute<T extends FoundStop>(stops: readonly T[], route: string): T[] {
  const wanted = route.toLowerCase();
  return stops.filter((stop) => stop.routes.some((ref) => ref.mode === 'bus' && ref.route.toLowerCase() === wanted));
}

/** Resolves the initial agency and route from URL query parameters, defaulting to OC Transpo route 7 when available. */
export function selectInitialRoute(
  routes: readonly ReliabilityRoute[],
  wantedAgency: string | undefined,
  wantedRoute: string | undefined,
): { readonly agency: ReliabilityAgency; readonly route: string } | null {
  if (routes.length === 0) return null;
  const agencyHint: ReliabilityAgency | null = wantedAgency === 'oc-transpo' || wantedAgency === 'sto' ? wantedAgency : null;
  if (agencyHint !== null) {
    const ofAgency = routes.filter((entry) => entry.agency === agencyHint);
    if (ofAgency.length > 0) {
      const picked =
        ofAgency.find((entry) => entry.route === wantedRoute) ??
        (agencyHint === 'oc-transpo' ? ofAgency.find((entry) => entry.route === '7') : undefined) ??
        ofAgency[0]!;
      return { agency: picked.agency, route: picked.route };
    }
  }
  if (wantedRoute !== undefined) {
    const picked =
      routes.find((entry) => entry.agency === 'oc-transpo' && entry.route === wantedRoute) ??
      routes.find((entry) => entry.route === wantedRoute);
    if (picked) return { agency: picked.agency, route: picked.route };
  }
  const fallback =
    routes.find((entry) => entry.agency === 'oc-transpo' && entry.route === '7') ??
    routes.find((entry) => entry.agency === 'oc-transpo') ??
    routes[0]!;
  return { agency: fallback.agency, route: fallback.route };
}
