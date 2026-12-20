import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import { AgencySchema } from '../schedule/agency.ts';
import { encodePolyline } from '../polyline.ts';
import { ModeSchema } from '../schedule/mode.ts';
import { numberOrder, type Schedule, type TripEnd } from '../schedule/schedule.ts';
import { serviceDayOrigin } from '../schedule/service-day.ts';
import { stoCredit, stoUpdated } from '../sto-credit.ts';
import { type DeparturesLanguage, fill } from './next-departures-copy.ts';
import { requireSchedule } from './require-schedule.ts';
import { clockTime, requireServiceDate, serviceDateInput } from './time.ts';

export const routeScheduleInput = z.object({
  route: z.string().trim().min(1).describe('The route number as find_route gives it, e.g. "7", or "1" for O-Train Line 1.'),
  agency: AgencySchema.default('oc-transpo').describe('oc-transpo, or sto for an STO route in Gatineau. Both number routes, so one number can name two.'),
  date: serviceDateInput,
  language: z.enum(['en', 'fr']).default('en').describe('Language of the reply text and the note. Use "fr" when the user writes in French.'),
});

const endOutput = z.object({
  name: z.string(),
  stop_code: z.string().nullable().describe('null for an STO stop and for the few OC Transpo stops without a 4-digit code.'),
});

export const routeScheduleOutput = z.object({
  route: z.string(),
  agency: AgencySchema,
  mode: ModeSchema,
  name: z.string().describe('The route name as the timetable prints it. Names the timetable gives the same number are joined with " / ".'),
  date: z.string().describe('The service day, YYYY-MM-DD.'),
  note: z.string(),
  directions: z
    .array(
      z.object({
        headsign: z.string(),
        from: endOutput.describe('Where these trips start.'),
        to: endOutput.describe('Where these trips end.'),
        times: z.array(z.string()).describe('When each trip leaves `from`, as HH:MM, Ottawa time, in order. Those after midnight belong to this service day and come last.'),
      }),
    )
    .describe('One entry per destination and pair of end stops, by destination. A trip that runs only part of the route has its own entry. Empty when nothing is scheduled.'),
  trips: z.number().int().describe('Trips in all directions.'),
});

export type RouteScheduleResult = z.infer<typeof routeScheduleOutput>;

/**
 * Sent as the tool result's `_meta` so map views can draw each direction without bloating LLM context.
 * `directions[i]` matches `result.directions[i]`.
 */
export const routeScheduleMeta = z.object({
  'ottawamcp/directions': z.array(
    z.object({
      path: z.string().describe('Encoded polyline for one representative trip of this direction.'),
      stops: z.array(
        z.object({
          name: z.string(),
          stop_code: z.string().nullable(),
          latitude: z.number(),
          longitude: z.number(),
        }),
      ),
    }),
  ),
});

export type RouteScheduleMeta = z.infer<typeof routeScheduleMeta>;

export const routeScheduleDescription =
  'Every trip of one OC Transpo or STO route on one service day, grouped by direction: the destination shown, where the trips start and end, ' +
  'and when each leaves its first stop. Use it for "when does the 7 run on Sunday" or "when is the last 61". ' +
  'Times are the timetable\'s, not live predictions. Give the route number from find_route, agency (default oc-transpo) and date as YYYY-MM-DD (default today). ' +
  'For the times at one stop, use stop_schedule.';

type Direction = RouteScheduleResult['directions'][number];

const en = {
  header: '{label}, {name}, {date}:',
  route: 'Route {route}',
  oTrain: 'O-Train {route}',
  stoRoute: 'STO Route {route}',
  direction: 'Toward {headsign}, {from} to {to}: {times}',
  note: 'Timetable times, not live predictions. Each time is when a trip leaves its first stop. Departures after midnight belong to this service day and come last.',
  none: 'Route {route} has no trips scheduled on {date}.',
  unknown: {
    'oc-transpo': 'No OC Transpo route is numbered {route}. Use find_route to look it up.',
    sto: 'No STO route is numbered {route}. Use find_route to look it up.',
  },
};

const fr: typeof en = {
  header: '{label}, {name}, {date} :',
  route: 'Ligne {route}',
  oTrain: 'O-Train {route}',
  stoRoute: 'Ligne {route} de la STO',
  direction: 'Vers {headsign}, de {from} à {to} : {times}',
  note: 'Heures de l’horaire, et non prévisions en direct. Chaque heure est le départ d’un voyage à son premier arrêt. Les départs après minuit font partie de cette journée de service et viennent en dernier.',
  none: 'La ligne {route} n’a aucun voyage prévu le {date}.',
  unknown: {
    'oc-transpo': 'Aucune ligne d’OC Transpo ne porte le numéro {route}. Utilisez find_route pour la trouver.',
    sto: 'Aucune ligne de la STO ne porte le numéro {route}. Utilisez find_route pour la trouver.',
  },
};

const COPY: Record<DeparturesLanguage, typeof en> = { en, fr };

export function routeSchedule(
  deps: { schedule: Schedule | null; now: Temporal.Instant },
  input: z.output<typeof routeScheduleInput>,
): { result: RouteScheduleResult; meta: RouteScheduleMeta } {
  const schedule = requireSchedule(deps.schedule);
  const { route, agency } = input;
  const named = schedule.routes.filter((summary) => summary.agency === agency && summary.route === route);
  const first = named[0];
  if (!first) throw new ToolError('UNKNOWN_ROUTE', fill(en.unknown[agency], { route }), fill(fr.unknown[agency], { route }));
  const date = requireServiceDate(schedule, input.date, deps.now);
  const origin = serviceDayOrigin(date, schedule.timezone);
  const end = ({ name, code }: TripEnd) => ({ name, stop_code: code });
  const directions = new Map<string, { direction: Direction; patterns: Map<number, number> }>();
  const trips = schedule.routeTrips({ route, agency, serviceDate: date });
  for (const trip of trips) {
    const key = [trip.headsign, trip.from.name, trip.from.code, trip.to.name, trip.to.code].join('\0');
    let entry = directions.get(key);
    if (!entry) directions.set(key, (entry = { direction: { headsign: trip.headsign, from: end(trip.from), to: end(trip.to), times: [] }, patterns: new Map() }));
    entry.direction.times.push(clockTime(origin, trip.secs, schedule.timezone));
    entry.patterns.set(trip.pattern, (entry.patterns.get(trip.pattern) ?? 0) + 1);
  }
  const ordered = [...directions.values()].sort(
    (a, b) => numberOrder.compare(a.direction.headsign, b.direction.headsign) || b.direction.times.length - a.direction.times.length,
  );
  const copy = COPY[input.language];
  const credit = agency === 'sto' ? [stoCredit(input.language, stoUpdated(null, schedule.importedOn(), schedule.feedEnd.toString()))] : [];
  const directionMaps = ordered.map(({ patterns }) => {
    const [topPattern] = [...patterns.entries()].sort((a, b) => b[1] - a[1])[0]!;
    const mapped = schedule.patternMap(topPattern);
    return {
      path: encodePolyline(mapped.path),
      stops: mapped.stops.map((stop) => ({
        name: stop.name,
        stop_code: stop.code,
        latitude: stop.location.lat,
        longitude: stop.location.lon,
      })),
    };
  });
  return {
    result: {
      route,
      agency,
      mode: first.mode,
      name: named.map((summary) => summary.name).join(' / '),
      date: date.toString(),
      note: [trips.length > 0 ? copy.note : fill(copy.none, { route, date: date.toString() }), ...credit].join(' '),
      directions: ordered.map(({ direction }) => direction),
      trips: trips.length,
    },
    meta: { 'ottawamcp/directions': directionMaps },
  };
}

/** One line per direction, in the language the caller asked for. */
export function routeScheduleText(result: RouteScheduleResult, language: DeparturesLanguage = 'en'): string {
  const copy = COPY[language];
  const label = fill(result.mode === 'o-train' ? copy.oTrain : result.agency === 'sto' ? copy.stoRoute : copy.route, { route: result.route });
  const stop = ({ name, stop_code }: Direction['from']) => (stop_code === null ? name : `${name} (${stop_code})`);
  const lines = result.directions.map((direction) =>
    fill(copy.direction, { headsign: direction.headsign, from: stop(direction.from), to: stop(direction.to), times: direction.times.join(' ') }),
  );
  return [fill(copy.header, { label, name: result.name, date: result.date }), ...lines, result.note].join('\n');
}
