import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { describe, test } from 'node:test';
import { planJourneys, type Option, type PlanRequest, type When } from '../src/planner/plan.ts';
import { RULES, walkLimits } from '../src/planner/rules.ts';
import { serviceDayOrigin, toGtfsDate } from '../src/schedule/service-day.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { place, type Spot, tinyCity } from './tiny-city.ts';
import { openSchedule } from '../src/schedule/schedule.ts';

/**
 * Property checks for trip planning. Every sampled query runs through `planJourneys`, the planner behind
 * `commute_advice`, and every itinerary it returns must satisfy the properties in `checkOption`.
 *
 * Failures print the seed, the query index and the query. Rerun one with `TRIP_SEED=<seed>`.
 * To run the same properties on a real OC Transpo database: `TRIP_PROPERTIES_DB=<path to gtfs.sqlite>`.
 *
 * The planner's own transfer rule is `RULES.minChangeSeconds` (120 s) or the walking time between the two
 * stops, whichever is longer. `checkOption` checks exactly that, from the legs alone.
 */

const SEED = Number(process.env['TRIP_SEED'] ?? 20270309);
const QUERIES = Number(process.env['TRIP_QUERIES'] ?? 300);

/** mulberry32: a small seeded generator, so a failing query can be replayed. */
function prng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (low: number, high: number) => low + Math.floor(next() * (high - low + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
  };
}
type Rng = ReturnType<typeof prng>;

const clock = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

/** A random city: a jittered grid of stops, some with a second stop close by, and routes both ways at fixed headways, one of them an express. */
function randomCity(rng: Rng) {
  const stops: Record<string, Spot> = {};
  const platformOf: Record<string, string> = {};
  const names: string[] = [];
  for (let x = 0; x < 6; x++) {
    for (let y = 0; y < 6; y++) {
      const name = `S${x}_${y}`;
      stops[name] = [x * 700 + rng.int(-150, 150), y * 700 + rng.int(-150, 150)];
      names.push(name);
    }
  }
  for (const name of names.filter(() => rng.next() < 0.7)) {
    const [east, north] = stops[name]!;
    const twin = `${name}b`;
    stops[twin] = [east + rng.int(-200, 200), north + rng.int(-200, 200)];
    if (rng.next() < 0.3) platformOf[twin] = name;
    names.push(twin);
  }
  const trips: { route: string; calls: string[] }[] = [];
  for (let r = 0; r < 14; r++) {
    const express = r === 0;
    // A route is a walk across the grid in a mostly straight line, so lines cross one another.
    const horizontal = r % 2 === 0;
    const line = rng.int(0, 5);
    const length = rng.int(4, 6);
    const first = rng.int(0, 6 - length);
    const route: string[] = [];
    for (let i = 0; i < length; i++) {
      const [x, y] = horizontal ? [first + i, line] : [line, first + i];
      const base = `S${x}_${y}`;
      // Horizontal routes use the twin where there is one, so crossing routes meet only by a short walk.
      route.push(horizontal && stops[`${base}b`] ? `${base}b` : base);
    }
    const stopsOf = express ? route.filter((_, i) => i === 0 || i === route.length - 1 || i % 2 === 0) : route;
    const headway = express ? 20 * 60 : rng.int(8, 30) * 60;
    const speed = express ? 14 : 7;
    for (const direction of [stopsOf, stopsOf.toReversed()]) {
      for (let start = 5 * 3600 + rng.int(0, 600); start < 23.5 * 3600; start += headway) {
        let time = start;
        const calls = direction.map((stop, i) => {
          if (i > 0) {
            const [ae, an] = stops[direction[i - 1]!]!;
            const [be, bn] = stops[stop]!;
            time += Math.round(Math.hypot(ae - be, an - bn) / speed) + 20;
          }
          const mode = i === 1 && !express && rng.next() < 0.05 ? ' alight only' : '';
          return `${stop} ${clock(time)}${mode}`;
        });
        trips.push({ route: express ? 'X1' : `R${r}`, calls });
      }
    }
  }
  return { stops, platformOf, trips, names };
}

type Query = {
  readonly from: readonly { lat: number; lon: number }[];
  readonly to: readonly { lat: number; lon: number }[];
  readonly when: When;
  readonly walkLimit: number | undefined;
  readonly limit: number;
};

type World = {
  readonly schedule: Schedule;
  readonly dbPath: string;
  /** A random point near a stop. */
  point(rng: Rng): { lat: number; lon: number };
};

const toLatLon = (spot: { latitude: number; longitude: number }) => ({ lat: spot.latitude, lon: spot.longitude });

function sampleQuery(world: World, rng: Rng): Query {
  const { schedule } = world;
  const dayCount = schedule.feedEnd.since(schedule.feedStart).days;
  // Stay clear of the ends of the feed: the search reaches a day either side.
  const date = schedule.feedStart.add({ days: rng.int(3, Math.max(3, dayCount - 3)) });
  const seconds = rng.next() < 0.1 ? rng.int(0, 5 * 3600) : rng.int(5 * 3600, 24 * 3600 - 1);
  const time = serviceDayOrigin(date, schedule.timezone).epochMilliseconds / 1000 + seconds;
  const from = world.point(rng);
  let to = world.point(rng);
  while (to.lat === from.lat && to.lon === from.lon) to = world.point(rng);
  return {
    from: [from],
    to: [to],
    when: { kind: rng.next() < 0.5 ? 'depart_at' : 'arrive_by', time },
    walkLimit: rng.pick([undefined, undefined, 400, 1200]),
    limit: rng.int(1, 5),
  };
}

function run(schedule: Schedule, query: Query) {
  const timetable = schedule.timetable();
  const network = timetable.network.walkingUpTo(walkLimits(query.walkLimit));
  const date = Temporal.Instant.fromEpochMilliseconds(query.when.time * 1000).toZonedDateTimeISO(schedule.timezone).toPlainDate();
  // The same service days `commute_advice` gives the search.
  const offsets = query.when.kind === 'depart_at' ? [-1, 0, 1] : [-2, -1, 0];
  const days = offsets.map((offset) => timetable.serviceDay(date.add({ days: offset }), null));
  const request: PlanRequest = { network, days, from: query.from, to: query.to, when: query.when, limit: query.limit };
  return { request, plan: planJourneys(request), network, timetable };
}

/** What a rider sees of an option, with nothing that is shared with the timetable's own objects. */
function project(option: Option) {
  return {
    leave: option.leave,
    arrive: option.arrive,
    rides: option.rides,
    legs: option.legs.map((leg) =>
      leg.kind === 'ride'
        ? ['ride', leg.trip.id, leg.trip.date, leg.pattern.id, leg.fromPosition, leg.toPosition, leg.depart, leg.arrive]
        : ['walk', leg.fromStop, leg.toStop, leg.depart, leg.metres, leg.seconds],
    ),
  };
}

type Checked = { itineraries: number; transfers: number; changeWalks: number; arriveBy: number; departAt: number; empty: number };

function checkQuery(world: World, query: Query, db: DatabaseSync, tally: Checked): void {
  const { request, plan, network, timetable } = run(world.schedule, query);
  const { when } = query;
  const dominates = (b: Option, a: Option) =>
    b.leave >= a.leave && b.arrive <= a.arrive && b.rides <= a.rides && (b.leave > a.leave || b.arrive < a.arrive || b.rides < a.rides);
  if (plan.options.length === 0) tally.empty++;

  // Same query twice: identical output.
  assert.deepEqual(plan.options.map(project), planJourneys(request).options.map(project), 'the same query gave different itineraries');

  const stopExists = db.prepare('SELECT 1 FROM stops WHERE id = ?');
  const tripRow = db.prepare(
    `SELECT t.timing, t.start, t.route, tm.pattern, (SELECT 1 FROM routes r WHERE r.id = t.route) AS has_route
     FROM trips t JOIN timings tm ON tm.id = t.timing WHERE t.id = ?`,
  );
  const patternStop = db.prepare('SELECT stop, can_board, can_alight FROM pattern_stops WHERE pattern = ? AND seq = ?');
  const callTimes = db.prepare('SELECT arrive, depart FROM timing_stops WHERE timing = ? AND seq = ?');

  const access = new Map(network.stopsNear(request.from).map((walk) => [walk.stop, walk]));
  const egress = new Map(network.stopsNear(request.to).map((walk) => [walk.stop, walk]));

  for (const [index, option] of plan.options.entries()) {
    const at = `option ${index} ${JSON.stringify(project(option))}`;
    tally.itineraries++;
    if (when.kind === 'arrive_by') tally.arriveBy++;
    else tally.departAt++;
    // Departure is before arrival.
    assert.ok(option.leave < option.arrive, `${at}: leave is not before arrive`);
    // The itinerary respects the request.
    if (when.kind === 'depart_at') assert.ok(option.leave >= when.time, `${at}: leaves before the requested time ${when.time}`);
    else assert.ok(option.arrive <= when.time, `${at}: arrives after the requested time ${when.time}`);

    const legs = option.legs;
    assert.ok(legs.length > 0, `${at}: no legs`);
    const rides = legs.filter((leg) => leg.kind === 'ride');
    assert.equal(rides.length, option.rides, `${at}: claims ${option.rides} rides, has ${rides.length}`);
    assert.ok(option.rides <= RULES.maxRides, `${at}: more than ${RULES.maxRides} rides`);

    const startOf = (leg: (typeof legs)[number]) => leg.depart;
    const endOf = (leg: (typeof legs)[number]) => (leg.kind === 'ride' ? leg.arrive : leg.depart + leg.seconds);

    // Times: the itinerary starts at or after `leave`, ends by `arrive`, and no leg ends after the next begins.
    assert.ok(startOf(legs[0]!) >= option.leave, `${at}: first leg starts before leave`);
    assert.ok(endOf(legs.at(-1)!) <= option.arrive, `${at}: last leg ends after arrive`);
    for (const leg of legs) assert.ok(startOf(leg) <= endOf(leg), `${at}: a leg ends before it starts`);
    for (let i = 1; i < legs.length; i++) assert.ok(endOf(legs[i - 1]!) <= startOf(legs[i]!), `${at}: leg ${i} starts before leg ${i - 1} ends`);
    assert.ok(legs.every((leg, i) => i === 0 || leg.kind === 'ride' || legs[i - 1]!.kind === 'ride'), `${at}: two walks in a row`);

    for (const [i, leg] of legs.entries()) {
      const before = legs[i - 1];
      const after = legs[i + 1];
      if (leg.kind === 'walk') {
        assert.ok(leg.metres > 0 && leg.seconds > 0, `${at}: empty walk`);
        assert.ok(leg.fromStop !== null || leg.toStop !== null, `${at}: a walk from the origin to the destination`);
        if (leg.fromStop === null) {
          // Access walk.
          assert.equal(i, 0, `${at}: walk from the origin is not first`);
          assert.equal(leg.depart, option.leave, `${at}: access walk does not start at leave`);
          const walk = access.get(leg.toStop!);
          assert.ok(walk && walk.metres === leg.metres && walk.seconds === leg.seconds, `${at}: access walk to stop ${leg.toStop} is not one the network offers`);
        } else if (leg.toStop === null) {
          assert.equal(i, legs.length - 1, `${at}: walk to the destination is not last`);
          const walk = egress.get(leg.fromStop);
          assert.ok(walk && walk.metres === leg.metres && walk.seconds === leg.seconds, `${at}: egress walk from stop ${leg.fromStop} is not one the network offers`);
        } else {
          // Change walk between two stops: walk-reachable by the network's own rule.
          const walk = network.changesAt(leg.fromStop).find((candidate) => candidate.stop === leg.toStop);
          assert.ok(walk && walk.metres === leg.metres && walk.seconds === leg.seconds, `${at}: stops ${leg.fromStop} and ${leg.toStop} are not walk-reachable`);
          tally.changeWalks++;
        }
        continue;
      }

      // Ride.
      const from = leg.pattern.stops[leg.fromPosition]!;
      const to = leg.pattern.stops[leg.toPosition]!;
      assert.ok(leg.fromPosition < leg.toPosition, `${at}: ride goes backwards`);
      // Not strict: real feeds have consecutive stops with the same time.
      assert.ok(leg.depart <= leg.arrive, `${at}: ride arrives before it departs`);
      assert.equal(leg.pattern.canBoard[leg.fromPosition], 1, `${at}: boards where boarding is not allowed`);
      assert.equal(leg.pattern.canAlight[leg.toPosition], 1, `${at}: alights where alighting is not allowed`);

      // Connectivity and the transfer rule.
      if (before?.kind === 'ride') {
        const previous = before.pattern.stops[before.toPosition]!;
        assert.equal(previous, from, `${at}: ride ${i} boards at stop ${from}, the previous ride got off at ${previous}`);
        assert.ok(leg.depart - before.arrive >= RULES.minChangeSeconds, `${at}: change of ${leg.depart - before.arrive} s is under ${RULES.minChangeSeconds} s`);
        tally.transfers++;
      } else if (before?.kind === 'walk') {
        assert.equal(before.toStop, from, `${at}: walk ends at stop ${before.toStop} but the ride boards at ${from}`);
        assert.ok(leg.depart >= endOf(before), `${at}: boards before the walk ends`);
        const earlier = legs[i - 2];
        if (earlier?.kind === 'ride') {
          assert.equal(before.fromStop, earlier.pattern.stops[earlier.toPosition], `${at}: change walk starts away from where the ride got off`);
          assert.ok(before.depart >= earlier.arrive, `${at}: change walk starts before the ride arrives`);
          const needed = Math.max(RULES.minChangeSeconds, before.seconds);
          assert.ok(leg.depart - earlier.arrive >= needed, `${at}: change of ${leg.depart - earlier.arrive} s is under the required ${needed} s`);
          tally.transfers++;
        }
      } else {
        const walk = access.get(from);
        assert.ok(walk && walk.metres === 0, `${at}: first boarding at stop ${from} is not at the origin`);
      }
      if (!after) {
        const walk = egress.get(to);
        assert.ok(walk && walk.metres === 0, `${at}: last alighting at stop ${to} is not at the destination`);
      }

      // Every id exists in the timetable, and the ride's times are the timetable's.
      assert.ok(stopExists.get(from) && stopExists.get(to), `${at}: unknown stop`);
      const row = tripRow.get(leg.trip.id) as { timing: number; start: number; route: number; pattern: number; has_route: number | null } | undefined;
      assert.ok(row, `${at}: trip ${leg.trip.id} is not in the timetable`);
      assert.ok(row.has_route, `${at}: trip ${leg.trip.id} has no route`);
      assert.equal(row.pattern, leg.pattern.id, `${at}: trip ${leg.trip.id} is not on pattern ${leg.pattern.id}`);
      assert.ok(timetable.network.patterns.has(leg.pattern.id), `${at}: unknown pattern`);
      for (const [position, stop] of [[leg.fromPosition, from], [leg.toPosition, to]] as const) {
        const stopRow = patternStop.get(leg.pattern.id, position) as { stop: number } | undefined;
        assert.equal(stopRow?.stop, stop, `${at}: pattern ${leg.pattern.id} position ${position} is not stop ${stop} in the database`);
      }
      const origin = serviceDayOrigin(Temporal.PlainDate.from(String(leg.trip.date).replace(/(\d{4})(\d\d)(\d\d)/, '$1-$2-$3')), world.schedule.timezone).epochMilliseconds / 1000;
      const boarded = callTimes.get(row.timing, leg.fromPosition) as { depart: number } | undefined;
      const alighted = callTimes.get(row.timing, leg.toPosition) as { arrive: number } | undefined;
      assert.equal(leg.depart, origin + row.start + boarded!.depart, `${at}: departure differs from the database`);
      assert.equal(leg.arrive, origin + row.start + alighted!.arrive, `${at}: arrival differs from the database`);
      assert.equal(typeof toGtfsDate, 'function');
    }

    // The search's own claim about when the rider arrives is what the legs deliver.
    assert.equal(endOf(legs.at(-1)!), option.arrive, `${at}: legs arrive at ${endOf(legs.at(-1)!)}, not ${option.arrive}`);
  }

  // The options are distinct and none beats another on leaving later, arriving sooner and fewer vehicles.
  for (const a of plan.options) {
    for (const b of plan.options) {
      if (a === b) continue;
      assert.ok(!dominates(b, a), `dominated: ${JSON.stringify([a.leave, a.arrive, a.rides])} by ${JSON.stringify([b.leave, b.arrive, b.rides])}`);
      assert.ok(!(a.leave === b.leave && a.arrive === b.arrive && a.rides === b.rides), 'two options are identical in time and rides');
    }
  }
  assert.ok(plan.options.length <= query.limit, 'more options than the limit');
}

function runProperties(world: World, label: string, rng: Rng, expectCoverage: boolean, diagnostic: (message: string) => void): void {
  const db = new DatabaseSync(world.dbPath, { readOnly: true });
  const tally: Checked = { itineraries: 0, transfers: 0, changeWalks: 0, arriveBy: 0, departAt: 0, empty: 0 };
  try {
    for (let i = 0; i < QUERIES; i++) {
      const query = sampleQuery(world, rng);
      try {
        checkQuery(world, query, db, tally);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(`${label}: seed ${SEED}, query ${i} of ${QUERIES}: ${message}\nquery: ${JSON.stringify(query)}`, { cause: error });
      }
    }
  } finally {
    db.close();
  }
  diagnostic(`${label}: seed ${SEED}, ${QUERIES} queries, ${tally.itineraries} itineraries (${tally.departAt} depart_at, ${tally.arriveBy} arrive_by), ${tally.transfers} transfers, ${tally.changeWalks} change walks, ${tally.empty} empty results`);
  if (expectCoverage) {
    // A test that never sees a transfer proves nothing about transfers.
    assert.ok(tally.itineraries >= 200, `only ${tally.itineraries} itineraries: the sampled queries are too easy or too hard`);
    assert.ok(tally.transfers >= 50, `only ${tally.transfers} transfers sampled`);
    assert.ok(tally.changeWalks >= 10, `only ${tally.changeWalks} change walks sampled`);
    assert.ok(tally.arriveBy >= 50 && tally.departAt >= 50, 'both kinds of query need samples');
  }
}

describe('trip planning properties', () => {
  test(`random city: every itinerary of ${QUERIES} seeded queries holds the properties`, async (t) => {
    const rng = prng(SEED);
    const city = randomCity(rng);
    const built = await tinyCity({ stops: city.stops, platformOf: city.platformOf, trips: city.trips });
    const names = Object.keys(city.stops);
    const world: World = {
      schedule: built.schedule,
      dbPath: built.dbPath,
      point(r) {
        const [east, north] = city.stops[r.pick(names)]!;
        return toLatLon(place([east + r.int(-300, 300), north + r.int(-300, 300)]));
      },
    };
    runProperties(world, 'random city', rng, true, (message) => t.diagnostic(message));
  });
});

const realDb = process.env['TRIP_PROPERTIES_DB'];
describe('trip planning properties on a real timetable', { skip: !realDb || !existsSync(realDb) ? 'set TRIP_PROPERTIES_DB to a gtfs.sqlite built from the OC Transpo feed' : false }, () => {
  test(`every itinerary of ${QUERIES} seeded queries holds the properties`, (t) => {
    const schedule = openSchedule(realDb!);
    assert.ok(schedule);
    const rng = prng(SEED);
    const stops = schedule.stops;
    const world: World = {
      schedule,
      dbPath: realDb!,
      point(r) {
        const { location } = r.pick(stops);
        // Up to 400 m in each direction.
        return { lat: location.lat + r.int(-360, 360) / 111_195, lon: location.lon + r.int(-500, 500) / 111_195 };
      },
    };
    runProperties(world, 'real timetable', rng, false, (message) => t.diagnostic(message));
    schedule.close();
  });
});
