import * as z from 'zod/v4';
import { ToolError } from '../errors.ts';
import type { LiveReading } from '../live/live-feed.ts';
import { alertsFor, type ServiceAlerts } from '../live/service-alerts.ts';
import { numberOrder, type Schedule } from '../schedule/schedule.ts';
import { routeInput } from './find-route.ts';
import { alertCheckOutput, AlertKindSchema, liveCheck } from './live-check.ts';
import { type DeparturesLanguage, fill } from './next-departures-copy.ts';
import { requireSchedule } from './require-schedule.ts';
import { isoTime } from './time.ts';

export const serviceStatusInput = z.object({
  route: routeInput
    .optional()
    .describe('Only this route, e.g. "1", "7" or "Line 1". Leave out for every active alert, grouped by route.'),
  language: z.enum(['en', 'fr']).default('en').describe('Language of the reply text and OC Transpo alerts. Use "fr" when the user writes in French.'),
});

export const serviceStatusOutput = z.object({
  alert_check: alertCheckOutput,
  route: z.string().nullable().describe('The route asked about, as its number. Null when not filtered.'),
  alerts: z.array(
    z.object({
      id: z.string(),
      kind: AlertKindSchema,
      header: z.string(),
      summary: z.string().describe('The first sentence of OC Transpo’s notice. The full notice is at url.'),
      routes: z.array(z.string()),
      published: z.string().describe('When OC Transpo posted it. The notice itself says when the change starts and ends.'),
      url: z.string(),
    }),
  ).describe('Each active alert once.'),
  by_route: z.array(z.object({ route: z.string().nullable(), alert_ids: z.array(z.string()) })).describe(
    'Alert ids per route. A notice that names several routes is under each. route is null for notices that name no route, such as a stop or station notice.',
  ),
});

export type ServiceStatusResult = z.infer<typeof serviceStatusOutput>;

export const serviceStatusDescription =
  'Active OC Transpo service alerts (detours, closures, replacement buses, O-Train disruptions), grouped by route. Use it for "is the ' +
  'Confederation Line running normally?" (route "1"), because the O-Train has no live predictions. Give a route to check one, or leave it out for all ' +
  'of them. A route with no alert says so. Only OC Transpo publishes alerts here; STO does not. Alerts are usually less than a minute old. ' +
  'For the buses of a stop, next_departures already lists the alerts that name it.';

const SUMMARY_CHARS = 160;

const en = {
  unavailable: 'Service alerts are not available: {reason}',
  none: 'No active OC Transpo alerts, as of {time}.',
  noneOnRoute: 'Route {route}: no active OC Transpo alerts, as of {time}.',
  countOne: '1 active OC Transpo alert, as of {time}:',
  countMany: '{count} active OC Transpo alerts, as of {time}:',
  route: 'Route {route}',
  other: 'Other notices',
  group: '{label}:',
  seeAbove: '{label}: see {ids} above',
  asAbove: '{id} as above',
};

/** The feed's `reason` is written in English only, so the French sentence leaves it in `alert_check`. */
const fr: typeof en = {
  unavailable: 'Les avis de service ne sont pas disponibles : le flux d’avis d’OC Transpo n’a pas répondu ou n’est pas lu sur ce serveur.',
  none: 'Aucun avis d’OC Transpo en vigueur à {time}.',
  noneOnRoute: 'Ligne {route} : aucun avis d’OC Transpo en vigueur à {time}.',
  countOne: 'Avis d’OC Transpo en vigueur : 1, à {time}.',
  countMany: 'Avis d’OC Transpo en vigueur : {count}, à {time}.',
  route: 'Ligne {route}',
  other: 'Autres avis',
  group: '{label} :',
  seeAbove: '{label} : voir {ids} plus haut',
  asAbove: '{id} déjà indiqué',
};

const COPY: Record<DeparturesLanguage, typeof en> = { en, fr };

/** The first sentence, cut at a word when it is long. */
function firstSentence(text: string): string {
  const end = /[.!?](?:\s|$)/.exec(text);
  const sentence = end ? text.slice(0, end.index + 1) : text;
  if (sentence.length <= SUMMARY_CHARS) return sentence;
  const cut = sentence.lastIndexOf(' ', SUMMARY_CHARS);
  return `${sentence.slice(0, cut > 0 ? cut : SUMMARY_CHARS)}…`;
}

export function serviceStatus(
  deps: { schedule: Schedule | null; alerts: LiveReading<ServiceAlerts> },
  input: z.output<typeof serviceStatusInput>,
): ServiceStatusResult {
  const schedule = requireSchedule(deps.schedule);
  const requested = input.route ?? null;
  const matched = requested === null ? null : schedule.routes.find((known) => known.route.toLowerCase() === requested.toLowerCase());
  if (requested !== null && !matched) {
    throw new ToolError(
      'UNKNOWN_ROUTE',
      `No route ${requested} in the timetable. Use find_route to look one up.`,
      `Aucune ligne ${requested} à l’horaire. Utilisez find_route pour la trouver.`,
    );
  }
  const route = matched?.route ?? null;
  const check = liveCheck(deps.alerts, schedule.timezone);
  if (deps.alerts.status === 'unavailable') return { alert_check: check, route, alerts: [], by_route: [] };
  const active = route === null ? deps.alerts.feed.alerts : alertsFor(deps.alerts.feed.alerts, [route], []);
  const groups = new Map<string | null, string[]>();
  for (const alert of active) {
    for (const name of route !== null ? [route] : alert.routes.length > 0 ? alert.routes : [null]) {
      groups.set(name, [...(groups.get(name) ?? []), alert.id]);
    }
  }
  const named = [...groups.keys()].filter((name): name is string => name !== null).sort(numberOrder.compare);
  return {
    alert_check: check,
    route,
    alerts: active.map((alert) => ({
      id: alert.id,
      kind: alert.kind,
      header: alert.header,
      summary: firstSentence(alert.description),
      routes: [...alert.routes],
      published: isoTime(Temporal.Instant.fromEpochMilliseconds(alert.published * 1000), schedule.timezone),
      url: alert.url,
    })),
    by_route: [...named, ...(groups.has(null) ? [null] : [])].map((name) => ({ route: name, alert_ids: groups.get(name)! })),
  };
}

export function serviceStatusText(result: ServiceStatusResult, language: DeparturesLanguage = 'en'): string {
  const copy = COPY[language];
  if (result.alert_check.status === 'unavailable') return fill(copy.unavailable, { reason: result.alert_check.reason });
  const time = result.alert_check.as_of.slice(11, 16);
  if (result.alerts.length === 0) {
    return result.route === null ? fill(copy.none, { time }) : fill(copy.noneOnRoute, { route: result.route, time });
  }
  const alerts = new Map(result.alerts.map((alert) => [alert.id, alert]));
  const shown = new Set<string>();
  const lines = result.by_route.map(({ route, alert_ids }) => {
    const label = route === null ? copy.other : fill(copy.route, { route });
    if (alert_ids.every((id) => shown.has(id))) return fill(copy.seeAbove, { label, ids: alert_ids.map((id) => `[${id}]`).join(', ') });
    const items = alert_ids.map((id) => {
      const alert = alerts.get(id)!;
      if (shown.has(id)) return fill(copy.asAbove, { id: `[${id}]` });
      shown.add(id);
      const detail = result.route === null ? '' : ` ${alert.summary}`;
      return `${alert.header.replace(/[.!?]$/, '')}.${detail} ${alert.url}`;
    });
    return `${fill(copy.group, { label })}\n${items.map((item) => `- ${item}`).join('\n')}`;
  });
  const count = result.alerts.length;
  return [fill(count === 1 ? copy.countOne : copy.countMany, { count: String(count), time }), ...lines].join('\n');
}
