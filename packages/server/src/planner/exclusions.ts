import * as z from 'zod/v4';
import type { Agency } from '../schedule/agency.ts';
import type { Mode } from '../schedule/mode.ts';
import type { Network } from './network.ts';
import { buildServiceDay, type ServiceDay } from './service-day.ts';

export type Service = { readonly agency: Agency; readonly mode: Mode; readonly route: string };

const ocBusesNumbered =
  (first: number, last: number) =>
  ({ agency, mode, route }: Service) =>
    agency === 'oc-transpo' && mode === 'bus' && /^\d+$/.test(route) && Number(route) >= first && Number(route) <= last;

/** Kinds of service a rider can leave out of a trip, by the routes each one covers. */
const EXCLUSIONS = {
  sto: ({ agency }: Service) => agency === 'sto',
  school: ocBusesNumbered(600, 699),
  special_event: ocBusesNumbered(400, 499),
} satisfies Record<string, (service: Service) => boolean>;

export type Exclusion = keyof typeof EXCLUSIONS;
export const ExclusionSchema = z.enum(Object.keys(EXCLUSIONS) as Exclusion[]);

const cache = new WeakMap<ServiceDay, Map<string, ServiceDay>>();

/** `day` without the trips of the routes `exclude` covers. With nothing to exclude, `day` itself. */
export function excluding(
  network: Network,
  routes: ReadonlyMap<number, Service>,
  day: ServiceDay,
  exclude: readonly Exclusion[],
): ServiceDay {
  if (exclude.length === 0) return day;
  const key = [...new Set(exclude)].sort().join();
  const known = cache.get(day) ?? new Map<string, ServiceDay>();
  cache.set(day, known);
  let kept = known.get(key);
  if (!kept) {
    const leftOut = new Set<number>();
    for (const [id, service] of routes) if (exclude.some((name) => EXCLUSIONS[name](service))) leftOut.add(id);
    kept = buildServiceDay(network, day.lines.flatMap((line) => line.trips).filter((trip) => !leftOut.has(trip.route)));
    known.set(key, kept);
  }
  return kept;
}
