import { existsSync, statfsSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as z from 'zod/v4';
import type { LiveFeed, LiveReading } from './live/live-feed.ts';
import type { ServiceAlertFeed } from './live/service-alerts.ts';
import { lastCheckedAt } from './schedule/refresh.ts';
import { SCHEMA_VERSION } from './schedule/schema.ts';
import type { TrafficFeeds } from './traffic/feeds.ts';
import type { RecorderHealth } from './reliability/recorder.ts';
import { type UsageMeter, usageSchema } from './usage.ts';

const LiveStatusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), asOf: z.string(), ageSeconds: z.number() }),
  z.object({ status: z.literal('down'), reason: z.string() }),
]);

const AgencyLiveStatusSchema = z.object({
  trips: LiveStatusSchema,
  buses: LiveStatusSchema,
});

const DiskStatusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), freeBytes: z.number(), totalBytes: z.number() }),
  z.object({ status: z.literal('unavailable'), reason: z.string() }),
]);

/** How the answers' data stand right now. Times are ISO instants, so the page can show them in its own language. */
export const feedStatusSchema = z.object({
  checkedAt: z.string(),
  timetable: z.discriminatedUnion('status', [
    z.object({
      status: z.enum(['current', 'ends-soon', 'ended', 'not-started']),
      feedStart: z.string().describe('First day the timetable covers, as YYYY-MM-DD.'),
      feedEnd: z.string().describe('Last day the timetable covers, as YYYY-MM-DD.'),
      daysLeft: z.number().describe('Days from today to feedEnd. Negative once it has ended.'),
      checkedAt: z.string().nullable().describe('When this server last asked OC Transpo and STO for a newer timetable.'),
      importedOn: z.string().nullable().describe('The day this timetable was imported, as YYYY-MM-DD. Null when that was not recorded.'),
    }),
    z.object({ status: z.enum(['missing', 'outdated']), reason: z.string() }),
  ]),
  liveTrips: LiveStatusSchema,
  liveBuses: LiveStatusSchema,
  liveAgencies: z
    .object({
      ocTranspo: AgencyLiveStatusSchema,
      sto: AgencyLiveStatusSchema,
    })
    .optional(),
  alerts: LiveStatusSchema,
  roadEvents: z.discriminatedUnion('status', [z.object({ status: z.literal('ok') }), z.object({ status: z.literal('down'), reason: z.string() })]),
  parkAndRide: z.discriminatedUnion('status', [z.object({ status: z.literal('ok') }), z.object({ status: z.literal('down'), reason: z.string() })]),
  usage: usageSchema,
  reliability: z.object({
    tripsTracked: z.number().int().describe('Trips the recorder is watching now.'),
    observationsLastHour: z.number().int().describe('Observations written in the last hour.'),
    finishedWithObservationShare: z.number().nullable().describe('Share of finished trips that produced at least one observation. Null when none have finished.'),
  }),
  disk: DiskStatusSchema.describe('Free and total space on the disk that holds the timetable.'),
});

export type FeedStatus = z.infer<typeof feedStatusSchema>;

/** Warn this many days before the timetable ends. OC Transpo publishes the next one a few weeks ahead. */
const ENDS_SOON_DAYS = 14;

export type StatusDeps = {
  readonly dbPath: string;
  readonly live: LiveFeed;
  /** Individual agency feeds that make up `live`, reported separately so one outage is not masked by the other. */
  readonly liveAgencies?: { readonly ocTranspo: LiveFeed; readonly sto: LiveFeed };
  readonly alerts: ServiceAlertFeed;
  readonly traffic: TrafficFeeds;
  readonly now: Temporal.Instant;
  /** The meter given to `createServerFactory`, whose counts go in the answer. */
  readonly usage: UsageMeter;
  /** Recorder health. Omitted when this process is not recording. */
  readonly reliability?: RecorderHealth;
};

const iso = (epochSeconds: number) => Temporal.Instant.fromEpochMilliseconds(epochSeconds * 1000).toString();

function liveStatus(reading: LiveReading<{ readonly at: number }>, now: Temporal.Instant): z.infer<typeof LiveStatusSchema> {
  if (reading.status === 'unavailable') return { status: 'down', reason: reading.reason };
  return { status: 'ok', asOf: iso(reading.feed.at), ageSeconds: Math.max(0, Math.round(now.epochMilliseconds / 1000 - reading.feed.at)) };
}

function timetableStatus(dbPath: string, now: Temporal.Instant): FeedStatus['timetable'] {
  if (!existsSync(dbPath)) return { status: 'missing', reason: 'The timetable has not been built on this server yet.' };
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    if (db.prepare('PRAGMA user_version').get()?.['user_version'] !== SCHEMA_VERSION) {
      return { status: 'outdated', reason: 'The timetable file was built by another version and needs a rebuild.' };
    }
    const meta = new Map(db.prepare('SELECT key, value FROM meta').all().map((row) => [String(row['key']), String(row['value'])]));
    const date = (key: string) => {
      const n = Number(meta.get(key));
      return Temporal.PlainDate.from({ year: Math.floor(n / 10_000), month: Math.floor(n / 100) % 100, day: n % 100 });
    };
    const timezone = meta.get('timezone') ?? 'America/Toronto';
    const today = now.toZonedDateTimeISO(timezone).toPlainDate();
    const feedStart = date('feed_start');
    const feedEnd = date('feed_end');
    const daysLeft = today.until(feedEnd, { largestUnit: 'day' }).days;
    const status = Temporal.PlainDate.compare(today, feedStart) < 0 ? 'not-started' : daysLeft < 0 ? 'ended' : daysLeft <= ENDS_SOON_DAYS ? 'ends-soon' : 'current';
    const checked = lastCheckedAt(dbPath);
    const imported = meta.get('imported_at');
    return {
      status,
      feedStart: feedStart.toString(),
      feedEnd: feedEnd.toString(),
      daysLeft,
      checkedAt: checked === null ? null : Temporal.Instant.fromEpochMilliseconds(Math.round(checked)).toString(),
      importedOn: imported && /^\d{4}-\d{2}-\d{2}/.test(imported) ? imported.slice(0, 10) : null,
    };
  } finally {
    db.close();
  }
}

function diskStatus(dbPath: string): FeedStatus['disk'] {
  try {
    const stats = statfsSync(dirname(dbPath));
    return { status: 'ok', freeBytes: stats.bsize * stats.bavail, totalBytes: stats.bsize * stats.blocks };
  } catch (error) {
    return { status: 'unavailable', reason: error instanceof Error ? error.message : String(error) };
  }
}

/** One look at every source the tools read. Reads the same cached feeds the tools do, so asking often costs nothing extra. */
export async function readFeedStatus({ dbPath, live, liveAgencies, alerts, traffic, now, usage, reliability }: StatusDeps): Promise<FeedStatus> {
  const down = async (read: () => Promise<unknown>) => {
    try {
      await read();
      return { status: 'ok' as const };
    } catch (error) {
      return { status: 'down' as const, reason: error instanceof Error ? error.message : String(error) };
    }
  };
  const readAgencies = async (agencies: NonNullable<StatusDeps['liveAgencies']>) => {
    const [ocTrips, ocBuses, stoTrips, stoBuses] = await Promise.all([
      agencies.ocTranspo.trips(),
      agencies.ocTranspo.buses(),
      agencies.sto.trips(),
      agencies.sto.buses(),
    ]);
    return {
      ocTranspo: { trips: liveStatus(ocTrips, now), buses: liveStatus(ocBuses, now) },
      sto: { trips: liveStatus(stoTrips, now), buses: liveStatus(stoBuses, now) },
    };
  };
  const [trips, buses, agencies, alertReading, roadEvents, parkAndRide] = await Promise.all([
    live.trips(),
    live.buses(),
    liveAgencies ? readAgencies(liveAgencies) : Promise.resolve(undefined),
    alerts.alerts('en'),
    down(() => traffic.roadEvents('en')),
    down(() => traffic.parkAndRides()),
  ]);
  return {
    checkedAt: now.toString(),
    timetable: timetableStatus(dbPath, now),
    liveTrips: liveStatus(trips, now),
    liveBuses: liveStatus(buses, now),
    ...(agencies && { liveAgencies: agencies }),
    alerts: liveStatus(alertReading, now),
    roadEvents,
    parkAndRide,
    usage: usage.snapshot(),
    reliability: reliability ?? { tripsTracked: 0, observationsLastHour: 0, finishedWithObservationShare: null },
    disk: diskStatus(dbPath),
  };
}
