import * as z from 'zod/v4';
import { AgencySchema } from '../schedule/agency.ts';
import { type Mode, ModeSchema } from '../schedule/mode.ts';
import type { RouteSummary, Schedule } from '../schedule/schedule.ts';
import { words } from './find-stop.ts';
import { stoCreditFor } from '../sto-credit.ts';
import { requireSchedule } from './require-schedule.ts';

export const findRouteInput = z
  .object({
    query: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        'A route number such as "7", "97" or "O-Train 1", or words from the route\'s name or a destination, e.g. "Bayshore" or "Hurdman". ' +
          '"O-Train" finds every O-Train line.',
      ),
    mode: ModeSchema.optional().describe('Only routes of this mode ("bus" or "o-train").'),
    limit: z.number().int().min(1).max(50).default(10).describe('Maximum number of routes to return.'),
  })
  .refine((input) => input.query !== undefined || input.mode !== undefined, { message: 'Give a query or a mode.' });

export const findRouteOutput = z.object({
  routes: z.array(
    z.object({
      route: z.string().describe('The route number riders see.'),
      agency: AgencySchema.describe('oc-transpo, or sto for STO buses in Gatineau. Both agencies number routes, so one number can name two routes.'),
      mode: ModeSchema,
      name: z.string().describe('The route name exactly as the timetable prints it. Most OC Transpo names read "A <> B" for the two ends.'),
      headsigns: z.array(z.string()).describe('The destinations the route\'s trips display, from the current timetable.'),
    }),
  ),
  sto_credit: z.string().nullable().describe('STO\'s required attribution when a returned route is theirs. Null otherwise.'),
});

export type FindRouteResult = z.infer<typeof findRouteOutput>;

export const findRouteDescription =
  'Find OC Transpo and STO routes by number or by words from the route name or a destination. Returns each route\'s ' +
  'agency, mode, its name as the timetable prints it (for most OC Transpo routes the two ends, such as "Lees <> Bayshore") ' +
  'and the destinations its trips display. Use this to learn where a route runs or which routes go to a place. ' +
  'Search "O-Train" or set mode to "o-train" to list the O-Train lines; mode alone lists every route of that mode. ' +
  'To find stops, use find_stop. Does not give a route\'s stops or times. Use next_departures for those.';

/** `Route 7`, `bus 7`, `line 1` and `O-Train 1` all mean the number. */
export const NUMBER_PREFIX = /^(?:o-?train|train|route|line|bus)\s+/i;

/** The `route` input of every tool that takes one. It reaches the tool as the number alone. */
export const routeInput = z
  .string()
  .trim()
  .min(1)
  .overwrite((route) => route.replace(NUMBER_PREFIX, ''));

const MODE_SEARCH_ALIASES: Readonly<Record<Mode, string>> = { 'o-train': 'o-train line', bus: 'bus', other: '' };

function matchRoute(route: RouteSummary, query: string, queryWords: readonly string[]): number | null {
  const number = query.replace(NUMBER_PREFIX, '').toLowerCase();
  if (route.route.toLowerCase() === number) return 0;
  const nameWords = words(`${route.name} ${route.headsigns.join(' ')} ${MODE_SEARCH_ALIASES[route.mode]}`);
  let exact = 0;
  for (const queryWord of queryWords) {
    if (nameWords.includes(queryWord)) exact++;
    else if (!nameWords.some((nameWord) => nameWord.startsWith(queryWord))) return null;
  }
  return queryWords.length === 0 ? null : 1 + queryWords.length - exact;
}

export function findRoute(deps: { schedule: Schedule | null }, input: z.output<typeof findRouteInput>): FindRouteResult {
  const schedule = requireSchedule(deps.schedule);
  const { query, mode } = input;
  const queryWords = query === undefined ? [] : words(query);
  const matches = schedule.routes.flatMap((route) => {
    if (mode !== undefined && route.mode !== mode) return [];
    const rank = query === undefined ? 0 : matchRoute(route, query, queryWords);
    return rank === null ? [] : [{ route, rank }];
  });
  // Array.prototype.sort is stable, and the routes are already in number order.
  matches.sort((a, b) => a.rank - b.rank);
  const routes = matches.slice(0, input.limit).map(({ route }) => ({ ...route, headsigns: [...route.headsigns] }));
  const sto = routes.some((route) => route.agency === 'sto');
  return {
    routes,
    sto_credit: sto ? stoCreditFor('en', schedule) : null,
  };
}

export function findRouteText(result: FindRouteResult): string {
  if (result.routes.length === 0) return 'No routes matched.';
  const lines = result.routes.map((route) => {
    const kind = route.agency === 'sto' ? 'STO' : route.mode === 'o-train' ? 'O-Train' : 'OC Transpo';
    const signs = route.headsigns.length > 0 ? ` Destinations shown: ${route.headsigns.join(', ')}.` : '';
    return `${route.route} (${kind}): ${route.name}.${signs}`;
  });
  return [...lines, ...(result.sto_credit ? [result.sto_credit] : [])].join('\n');
}
