import { accessSync, constants, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { getOrSet } from '../get-or-set.ts';
import type { LiveReading } from '../live/live-feed.ts';
import { isSameTrip } from '../live/own-trip.ts';
import { matchByStop } from '../live/predict.ts';
import type { LiveCall, LiveTrip, LiveTrips } from '../live/trip-updates.ts';
import type { Agency } from '../schedule/agency.ts';
import type { Schedule, TripTimes } from '../schedule/schedule.ts';
import { fromGtfsDate, serviceDayOrigin, toGtfsDate } from '../schedule/service-day.ts';
import { createScheduleStore } from '../schedule/store.ts';
import { pruneDailyExports, writeDailyReliabilityExport, yesterdayIn } from './export.ts';
import {
  createReliabilityHistory,
  MAX_DELAY_SECONDS,
  resolveDayType,
  type CancelledTrip,
  type DayType,
  type Observation,
  type ReliabilityHistory,
  type TripObservations,
} from './history.ts';

/** A stop enters the pending list when its predicted time is this close, since only these can be the last prediction before the bus passes. */
const NEAR_SECONDS = 10 * 60;
/**
 * A stop that leaves the feed was passed only if the bus was due within this many seconds at the last check. A stop that
 * vanishes while the bus was farther away left because the trip was cancelled, detoured or dropped by the feed, and says nothing about lateness.
 */
const PASSED_WITHIN_SECONDS = 3 * 60;
/** Predictions this long in the past are stale: the feed has not moved that vehicle. */
const STALE_SECONDS = 15 * 60;
/**
 * Just over the 30 seconds a live trip feed is cached. The cache stamps a reading a few ms after the check that fetched it
 * began, so a check 30 seconds later could be handed the same copy, and the next new one came a minute after the last.
 */
const CHECK_EVERY_MS = 31_000;
const PRUNE_EVERY_MS = 6 * 3600_000;
/** Trips of a service date run past midnight, to about 3:00. Yesterday is exported from this local hour, once they are over. */
export const EXPORT_FROM_HOUR = 4;
export const DEFAULT_RETENTION_DAYS = 90;

/** What the recorder needs from the timetable. A `Schedule` is one. */
export type TripSource = Pick<Schedule, 'timezone' | 'tripTimes'> & { readonly dayType?: Schedule['dayType'] | undefined };

/** The last prediction seen for one stop of a running trip. */
type Pending = { readonly stop: string; readonly scheduled: number; readonly delay: number; readonly dueAt: number; readonly seenAt: number };
type TripState = {
  readonly agency: Agency;
  readonly route: string;
  readonly date: number;
  readonly trip: string;
  readonly times: TripTimes | null;
  readonly origin: number;
  readonly pending: Map<number, Pending>;
  /** Stop sequences already observed. STO goes on listing a passed stop, which must not be taken again. */
  readonly passed: Set<number>;
};

export type RecorderHealth = {
  /** Trips the recorder is watching right now. */
  readonly tripsTracked: number;
  /** Observations written in the last hour. */
  readonly observationsLastHour: number;
  /** Share of trips that left the feed and produced at least one observation. Null when none have finished. */
  readonly finishedWithObservationShare: number | null;
};

export type Recorder = {
  /** Reads the trips of one live reading. Throws when the history cannot be written. */
  observe(feed: LiveTrips, source: TripSource, now: Temporal.Instant): void;
  health(now?: Temporal.Instant): RecorderHealth;
};

type FeedRecorder = Pick<Recorder, 'observe'> & {
  counts(now: Temporal.Instant): { readonly tripsTracked: number; readonly observationsLastHour: number; readonly finished: number; readonly finishedWithObservation: number };
};

function healthOf(recorders: readonly FeedRecorder[], now: Temporal.Instant): RecorderHealth {
  const counts = recorders.map((recorder) => recorder.counts(now));
  const total = (key: keyof (typeof counts)[number]) => counts.reduce((sum, count) => sum + count[key], 0);
  const finished = total('finished');
  return {
    tripsTracked: total('tripsTracked'),
    observationsLastHour: total('observationsLastHour'),
    finishedWithObservationShare: finished === 0 ? null : total('finishedWithObservation') / finished,
  };
}

/**
 * Turns successive readings of the live trip feed into one observation per trip and stop.
 *
 * Each check, the stops a bus is due at within 10 minutes keep their latest predicted delay. When a stop leaves the feed
 * the bus has passed it, and that last prediction, the nearest to the real passage, is the observation. It is written
 * once: later checks cannot add the stop again, and neither can a restart, because the history skips stops it has.
 *
 * STO goes on listing a stop the bus has passed, at a time that no longer changes. So an STO stop is also passed once its
 * time is past.
 */
function createFeedRecorder(history: ReliabilityHistory): FeedRecorder {
  const states = new Map<string, TripState>();
  const undatedStates = new Map<string, TripState>();
  let source: TripSource | null = null;
  const writes: { at: number; n: number }[] = [];
  let finished = 0;
  let finishedWithObservation = 0;
  const pruneWrites = (now: Temporal.Instant) => {
    const cutoff = now.epochMilliseconds - 3_600_000;
    while (writes.length > 0 && writes[0]!.at < cutoff) writes.shift();
  };

  return {
    counts(now) {
      pruneWrites(now);
      return {
        tripsTracked: states.size,
        observationsLastHour: writes.reduce((sum, write) => sum + write.n, 0),
        finished,
        finishedWithObservation,
      };
    },
    observe(feed, schedule, now) {
      // A new timetable may have other times for a trip id, so what was read from the old one is dropped.
      if (source !== null && source !== schedule) {
        states.clear();
        undatedStates.clear();
      }
      source = schedule;
      const origins = new Map<number, number>();
      const dayTypes = new Map<string, DayType>();
      const originOf = (date: number) => getOrSet(origins, date, () => serviceDayOrigin(fromGtfsDate(date), schedule.timezone).epochMilliseconds / 1000);
      const dayTypeOfDate = (date: number, agency: Agency) => getOrSet(dayTypes, `${agency}\0${date}`, () => resolveDayType(date, schedule, agency));
      const timesOf = (trip: string, update: LiveTrip) => {
        const times = schedule.tripTimes(trip);
        return times && isSameTrip(times, update.route) ? times : null;
      };
      const finishedTrips: TripObservations[] = [];
      const cancelled: CancelledTrip[] = [];
      const finish = (state: TripState) => {
        const observations = [...state.pending]
          .filter(([, { dueAt, seenAt }]) => dueAt - seenAt <= PASSED_WITHIN_SECONDS)
          .sort(([a], [b]) => a - b)
          .map(([sequence, { stop, scheduled, delay }]): Observation => ({ sequence, stop, scheduled, delay }));
        if (state.times && observations.length > 0) {
          finishedTrips.push({
            agency: state.agency,
            route: state.route,
            date: state.date,
            trip: state.trip,
            dayType: dayTypeOfDate(state.date, state.agency),
            observations,
          });
        }
        return observations.length;
      };

      const alive = new Set<string>();
      for (const [rawDate, trips] of feed.byDate) {
        for (const [trip, update] of trips) {
          if (update.kind === 'cancelled') {
            const times = timesOf(trip, update);
            const date = rawDate === 0 ? (times ? resolveTripDate(times, feed.at, schedule.timezone) : null) : rawDate;
            if (times?.mode === 'bus' && date !== null) {
              cancelled.push({
                agency: times.agency,
                route: times.route,
                date,
                trip,
                dayType: dayTypeOfDate(date, times.agency),
                start: times.start,
              });
            }
            if (rawDate === 0) {
              const prev = undatedStates.get(trip);
              if (prev) {
                states.delete(`${prev.date}:${trip}`);
                undatedStates.delete(trip);
              }
            } else {
              states.delete(`${rawDate}:${trip}`);
            }
            continue;
          }
          const tripFeedAt = update.feedAt ?? feed.at;
          let state = rawDate === 0 ? undatedStates.get(trip) : states.get(`${rawDate}:${trip}`);
          if (!state) {
            if (!hasNearCall(update, tripFeedAt)) continue;
            const times = timesOf(trip, update);
            const date = rawDate === 0 ? (times ? resolveTripDate(times, tripFeedAt, schedule.timezone) : null) : rawDate;
            if (date === null) continue;
            state = {
              agency: times?.agency ?? 'oc-transpo',
              route: times?.route ?? '',
              date,
              trip,
              times: times?.mode === 'bus' ? times : null,
              origin: originOf(date),
              pending: new Map(),
              passed: new Set(),
            };
            states.set(`${date}:${trip}`, state);
            if (rawDate === 0) undatedStates.set(trip, state);
          }
          const key = `${state.date}:${trip}`;
          alive.add(key);
          const { times, origin } = state;
          if (!times) continue;
          const present = new Set<number>();
          for (const [sequence, call] of resolveTripCalls(times, origin, update)) {
            if (state.passed.has(sequence)) continue;
            if (call.skipped) {
              state.pending.delete(sequence);
              continue;
            }
            const dueAt = due(call);
            const scheduled = times.calls.get(sequence);
            const stopKey = times.agency === 'oc-transpo' ? scheduled?.stop : (scheduled?.stopId ?? scheduled?.stop);
            if (dueAt === null || !scheduled || !stopKey) continue;
            present.add(sequence);
            if (!state.pending.has(sequence) && !isNear(dueAt, tripFeedAt)) continue;
            if (dueAt < tripFeedAt - STALE_SECONDS) {
              state.pending.delete(sequence);
              continue;
            }
            const at = call.depart === null ? scheduled.arrive : scheduled.depart;
            let delay = dueAt - (origin + at);
            // As in predict(): before its first departure the feed counts a waiting bus as leaving at once, so a bus that has not started is never early.
            if (tripFeedAt < origin + times.start) delay = Math.max(0, delay);
            if (Math.abs(delay) > MAX_DELAY_SECONDS) state.pending.delete(sequence);
            else state.pending.set(sequence, { stop: stopKey, scheduled: at, delay, dueAt, seenAt: tripFeedAt });
            // Left out of the stops still ahead, so it is written below. Not before the start, while its delay is held at 0 or more.
            if (times.agency === 'sto' && dueAt <= tripFeedAt && tripFeedAt >= origin + times.start) present.delete(sequence);
          }
          // Stops no longer in the feed, or past in STO's, were passed.
          const passed = new Map([...state.pending].filter(([sequence]) => !present.has(sequence)));
          if (passed.size > 0) {
            finish({ ...state, pending: passed });
            for (const sequence of passed.keys()) {
              state.pending.delete(sequence);
              state.passed.add(sequence);
            }
          }
        }
      }
      // A trip that left the feed is over, or was cancelled. Its last stops are told apart by how near the bus was.
      for (const [key, state] of states) {
        if (alive.has(key)) continue;
        const wrote = finish(state);
        if (state.times) {
          finished += 1;
          if (wrote > 0 || state.passed.size > 0) finishedWithObservation += 1;
        }
        states.delete(key);
        if (undatedStates.get(state.trip) === state) undatedStates.delete(state.trip);
      }
      if (finishedTrips.length > 0) {
        history.record(finishedTrips, now);
        writes.push({ at: now.epochMilliseconds, n: finishedTrips.reduce((sum, trip) => sum + trip.observations.length, 0) });
        pruneWrites(now);
      }
      if (cancelled.length > 0) history.recordCancellations(cancelled, now);
    },
  };
}

export function createRecorder({ history }: { readonly history: ReliabilityHistory }): Recorder {
  const recorder = createFeedRecorder(history);
  return { observe: recorder.observe, health: (now = Temporal.Now.instant()) => healthOf([recorder], now) };
}

const due = (call: { readonly arrive: number | null; readonly depart: number | null }) => call.depart ?? call.arrive;
const isNear = (dueAt: number | null, feedAt: number) => dueAt !== null && dueAt >= feedAt - 60 && dueAt <= feedAt + NEAR_SECONDS;

function hasNearCall(update: Extract<LiveTrip, { kind: 'running' }>, feedAt: number): boolean {
  const near = (call: LiveCall) => isNear(due(call), feedAt);
  return [...update.calls.values()].some(near) || [...(update.byStop?.values() ?? [])].some((list) => list.some(near));
}

function resolveTripDate(times: TripTimes, atEpochSec: number, timezone: string): number | null {
  const calDate = Temporal.Instant.fromEpochMilliseconds(atEpochSec * 1000).toZonedDateTimeISO(timezone).toPlainDate();
  const lastSec = Math.max(times.start, ...[...times.calls.values()].map((call) => call.depart));
  const midOffset = (times.start + lastSec) / 2;
  let bestDate: number | null = null;
  let bestDiff = 12 * 3600;
  for (const candidate of [calDate.subtract({ days: 1 }), calDate, calDate.add({ days: 1 })]) {
    const midEpoch = serviceDayOrigin(candidate, timezone).epochMilliseconds / 1000 + midOffset;
    const diff = Math.abs(atEpochSec - midEpoch);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestDate = toGtfsDate(candidate);
    }
  }
  return bestDate;
}

function resolveTripCalls(
  times: TripTimes,
  origin: number,
  update: Extract<LiveTrip, { kind: 'running' }>,
): Iterable<readonly [number, LiveCall]> {
  if (!update.byStop || update.byStop.size === 0) return update.calls;
  const sorted = [...times.calls.entries()].sort(([a], [b]) => a - b);
  const scheduled = {
    sequence: sorted.map(([sequence]) => sequence),
    stopId: sorted.map(([, call]) => call.stopId ?? ''),
    arrive: sorted.map(([, call]) => origin + call.arrive),
    depart: sorted.map(([, call]) => origin + call.depart),
  };
  const resolved = new Map<number, LiveCall>(update.calls);
  for (const [position, call] of matchByStop(scheduled, update.byStop)) {
    const sequence = scheduled.sequence[position]!;
    if (!resolved.has(sequence)) resolved.set(sequence, call);
  }
  return resolved;
}

export type ReliabilityConfig = {
  /** Where the history lives. */
  readonly path: string;
  readonly retentionDays: number;
  /** Whether to record. The history can be read either way. */
  readonly enabled: boolean;
};

/**
 * - `OTTAWA_RELIABILITY`: `0` turns recording off, `1` on. Unset follows `enabledByDefault`: the hosted server records, a stdio server on someone's machine does not.
 * - `OTTAWA_RELIABILITY_DB`: the file, else `reliability.sqlite` beside the timetable.
 * - `OTTAWA_RELIABILITY_DAYS`: how many days of history to keep, 90 unless set.
 */
export function reliabilityConfig(dbPath: string, enabledByDefault: boolean, env: NodeJS.ProcessEnv = process.env): ReliabilityConfig {
  const days = Number(env['OTTAWA_RELIABILITY_DAYS']);
  return {
    path: env['OTTAWA_RELIABILITY_DB'] || join(dirname(dbPath), 'reliability.sqlite'),
    retentionDays: Number.isInteger(days) && days > 0 ? days : DEFAULT_RETENTION_DAYS,
    enabled: env['OTTAWA_RELIABILITY'] === '1' ? true : env['OTTAWA_RELIABILITY'] === '0' ? false : enabledByDefault,
  };
}

/** `OTTAWA_RELIABILITY_EXPORT_DIR`, else `exports` beside the history. Each day's summary CSV goes there. */
export function reliabilityExportDir(config: Pick<ReliabilityConfig, 'path'>, env: NodeJS.ProcessEnv = process.env): string {
  return env['OTTAWA_RELIABILITY_EXPORT_DIR'] || join(dirname(config.path), 'exports');
}

export type ReliabilityDeps = {
  /** One or more cached agency trip-update feeds. Each gets its own recorder state so one agency outage never drops the other's tracked trips. */
  readonly trips: (() => Promise<LiveReading>) | readonly (() => Promise<LiveReading>)[];
  /** Runs `use` with the current timetable. A `ScheduleStore` does this. */
  readonly withSchedule: <T>(use: (schedule: Schedule | null) => T | Promise<T>) => Promise<T>;
  readonly history: ReliabilityHistory;
  readonly retentionDays: number;
  /** Where each day's summary CSV is written. No export when undefined. */
  readonly exportDir?: string | undefined;
  readonly clock?: () => number;
  readonly log?: (message: string, error?: unknown) => void;
};

export type ReliabilityRecorder = {
  /** One live-feed check. It never rejects: a failure is logged and the next check goes on. */
  check(): Promise<void>;
  health(): RecorderHealth;
};

/** The recorder with its error handling and pruning, and no timer. `startReliability` adds the timer. */
export function createReliabilityRecorder({
  trips,
  withSchedule,
  history,
  retentionDays,
  exportDir,
  clock = Date.now,
  log = (message, error) => console.error(message, error),
}: ReliabilityDeps): ReliabilityRecorder {
  const feedReaders = Array.isArray(trips) ? trips : [trips];
  const recorders = feedReaders.map(() => createFeedRecorder(history));
  const lastFeedFailures = feedReaders.map(() => '');
  let lastPrune = Number.NEGATIVE_INFINITY;
  let lastExported: number | null = null;
  let lastFailure = '';
  return {
    async check() {
      try {
        const readings = await Promise.allSettled(feedReaders.map((read) => read()));
        const now = Temporal.Instant.fromEpochMilliseconds(clock());
        await withSchedule((schedule) => {
          if (!schedule) return;
          readings.forEach((result, i) => {
            if (result.status === 'fulfilled') {
              if (result.value.status === 'checked') recorders[i]!.observe(result.value.feed, schedule, now);
              lastFeedFailures[i] = '';
            } else {
              const message = result.reason instanceof Error ? result.reason.message : String(result.reason);
              if (message !== lastFeedFailures[i]) log('ottawamcp reliability recording failed:', result.reason);
              lastFeedFailures[i] = message;
            }
          });
          if (clock() - lastPrune >= PRUNE_EVERY_MS) {
            lastPrune = clock();
            const cutoffDate = toGtfsDate(now.toZonedDateTimeISO(schedule.timezone).toPlainDate().subtract({ days: retentionDays }));
            history.prune(cutoffDate);
            if (exportDir !== undefined) pruneDailyExports(exportDir, cutoffDate);
          }
          const yesterday = yesterdayIn(now, schedule.timezone);
          if (exportDir !== undefined && yesterday !== lastExported && now.toZonedDateTimeISO(schedule.timezone).hour >= EXPORT_FROM_HOUR) {
            writeDailyReliabilityExport(history, exportDir, yesterday);
            lastExported = yesterday;
          }
        });
        lastFailure = '';
      } catch (error) {
        // The same failure on every check would drown the log, so it is told once until something else happens.
        const message = error instanceof Error ? error.message : String(error);
        if (message !== lastFailure) log('ottawamcp reliability recording failed:', error);
        lastFailure = message;
      }
    },
    health: () => healthOf(recorders, Temporal.Instant.fromEpochMilliseconds(clock())),
  };
}

export type Reliability = {
  /** For the `reliability` tool. It reads the file whether or not recording is on. */
  readonly history: ReliabilityHistory;
  health(): RecorderHealth;
  stop(): void;
};

/**
 * Starts recording with the server, unless it is off by `OTTAWA_RELIABILITY` or the data folder cannot be written. The timer
 * does not keep the process alive.
 */
export function startReliability(
  { dbPath, trips, enabledByDefault, log = (message, error) => console.error(message, error) }: Pick<ReliabilityDeps, 'trips' | 'log'> & { readonly dbPath: string; readonly enabledByDefault: boolean },
  env: NodeJS.ProcessEnv = process.env,
): Reliability {
  const config = reliabilityConfig(dbPath, enabledByDefault, env);
  const history = createReliabilityHistory(config.path, { write: config.enabled });
  const idle = { tripsTracked: 0, observationsLastHour: 0, finishedWithObservationShare: null };
  if (!config.enabled) return { history, health: () => idle, stop: () => history.close() };
  try {
    mkdirSync(dirname(config.path), { recursive: true });
    accessSync(dirname(config.path), constants.W_OK);
  } catch (error) {
    log(`ottawamcp reliability recording is off: ${dirname(config.path)} cannot be written.`, error);
    const readOnly = createReliabilityHistory(config.path, { write: false });
    return { history: readOnly, health: () => idle, stop: () => readOnly.close() };
  }
  // Its own handle on the timetable: the store reopens the file when the daily refresh swaps it.
  const store = createScheduleStore(dbPath);
  const recorder = createReliabilityRecorder({
    trips,
    withSchedule: (use) => store.withSchedule(use),
    history,
    retentionDays: config.retentionDays,
    exportDir: reliabilityExportDir(config, env),
    log,
  });
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void recorder.check().finally(() => (running = false));
  }, CHECK_EVERY_MS);
  timer.unref();
  return {
    history,
    health: () => recorder.health(),
    stop() {
      clearInterval(timer);
      store.close();
      history.close();
    },
  };
}
