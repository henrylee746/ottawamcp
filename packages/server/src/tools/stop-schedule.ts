import * as z from 'zod/v4';
import { getOrSet } from '../get-or-set.ts';
import { ModeSchema } from '../schedule/mode.ts';
import { numberOrder, type Schedule } from '../schedule/schedule.ts';
import { serviceDayOrigin } from '../schedule/service-day.ts';
import { StopCodeSchema } from '../schedule/stop-code.ts';
import { routeInput } from './find-route.ts';
import { type DeparturesLanguage, fill } from './next-departures-copy.ts';
import { stopServing } from './next-departures.ts';
import { requireSchedule } from './require-schedule.ts';
import { clockTime, requireServiceDate, serviceDateInput } from './time.ts';

export const stopScheduleInput = z.object({
  stop_code: StopCodeSchema.describe('4-digit stop code from find_stop, e.g. "3009". Covers every platform with that code.'),
  date: serviceDateInput,
  route: routeInput.optional().describe('Only this route short name, e.g. "1" (O-Train Line 1) or "95".'),
  language: z.enum(['en', 'fr']).default('en').describe('Language of the reply text and the note. Use "fr" when the user writes in French.'),
});

export const stopScheduleOutput = z.object({
  stop_code: z.string(),
  stop_name: z.string(),
  date: z.string().describe('The service day, YYYY-MM-DD.'),
  note: z.string(),
  groups: z
    .array(
      z.object({
        route: z.string(),
        mode: ModeSchema,
        headsign: z.string(),
        times: z.array(z.string()).describe('Scheduled departures as HH:MM, Ottawa time, in order. Those after midnight belong to this service day and come last.'),
      }),
    )
    .describe('One group per route and destination, in route number order. Empty when nothing is scheduled.'),
  total: z.number().int().describe('Departures in all groups.'),
});

export type StopScheduleResult = z.infer<typeof stopScheduleOutput>;

export const stopScheduleDescription =
  'Every scheduled OC Transpo departure (bus and O-Train) at a stop code on one service day, across all of its platforms, ' +
  'grouped by route and destination. Use it for "when does the 7 stop here on Saturday" or a whole day\'s timetable. ' +
  'Times are the timetable\'s, not live predictions. Use next_departures for the next few departures with live times. ' +
  'Give date as YYYY-MM-DD (default today) and route to keep one route. Call find_stop first if you only have a stop name.';

const en = {
  header: '{code} {name}, {date}:',
  route: 'Route {route} toward {headsign}: {times}',
  oTrain: 'O-Train {route} toward {headsign}: {times}',
  note: 'Timetable times, not live predictions. Departures after midnight belong to this service day and come last. For live times, use next_departures.',
  none: 'Nothing is scheduled at this stop on {date}.',
  noneOfRoute: 'Route {route} has nothing scheduled at this stop on {date}.',
};

const fr: typeof en = {
  header: '{code} {name}, {date} :',
  route: 'Ligne {route} vers {headsign} : {times}',
  oTrain: 'O-Train {route} vers {headsign} : {times}',
  note: 'Heures de l’horaire, et non prévisions en direct. Les départs après minuit font partie de cette journée de service et viennent en dernier. Pour les heures en direct, utilisez next_departures.',
  none: 'Aucun départ n’est prévu à cet arrêt le {date}.',
  noneOfRoute: 'Aucun départ de la ligne {route} n’est prévu à cet arrêt le {date}.',
};

const COPY: Record<DeparturesLanguage, typeof en> = { en, fr };

type Group = StopScheduleResult['groups'][number];

export function stopSchedule(deps: { schedule: Schedule | null; now: Temporal.Instant }, input: z.output<typeof stopScheduleInput>): StopScheduleResult {
  const schedule = requireSchedule(deps.schedule);
  const route = input.route ?? null;
  const stop = stopServing(schedule, input.stop_code, route);
  const date = requireServiceDate(schedule, input.date, deps.now);
  const origin = serviceDayOrigin(date, schedule.timezone);
  const groups = new Map<string, Group>();
  const departures = schedule.departures({ code: stop.code, serviceDate: date, fromSecs: 0, limit: Number.MAX_SAFE_INTEGER, route });
  for (const departure of departures) {
    const key = `${departure.route}\0${departure.headsign}`;
    const group = getOrSet(groups, key, () => ({ route: departure.route, mode: departure.mode, headsign: departure.headsign, times: [] }));
    group.times.push(clockTime(origin, departure.secs, schedule.timezone));
  }
  const copy = COPY[input.language];
  const none = route === null ? copy.none : copy.noneOfRoute;
  return {
    stop_code: stop.code,
    stop_name: stop.name,
    date: date.toString(),
    note: departures.length > 0 ? copy.note : fill(none, { route: route ?? '', date: date.toString() }),
    groups: [...groups.values()].sort((a, b) => numberOrder.compare(a.route, b.route) || numberOrder.compare(a.headsign, b.headsign)),
    total: departures.length,
  };
}

/** One line per route and destination, in the language the caller asked for. */
export function stopScheduleText(result: StopScheduleResult, language: DeparturesLanguage = 'en'): string {
  const copy = COPY[language];
  const header = fill(copy.header, { code: result.stop_code, name: result.stop_name, date: result.date });
  const lines = result.groups.map(({ route, mode, headsign, times }) => fill(mode === 'o-train' ? copy.oTrain : copy.route, { route, headsign, times: times.join(' ') }));
  return [header, ...lines, result.note].join('\n');
}
