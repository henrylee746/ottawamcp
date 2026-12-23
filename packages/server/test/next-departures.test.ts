import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { ToolError, toolErrorText } from '../src/errors.ts';
import type { Schedule } from '../src/schedule/schedule.ts';
import { nextDepartures, nextDeparturesInput } from '../src/tools/next-departures.ts';
import { fixtureSchedule } from './helpers.ts';
import { tinyCity } from './tiny-city.ts';

let schedule: Schedule;
before(async () => {
  schedule = await fixtureSchedule();
});

const NO_LIVE = { status: 'unavailable', reason: 'off' } as const;
const NOW = Temporal.Instant.from('2027-03-09T12:55:00Z'); // Tue 07:55 in Ottawa

function departures(input: Record<string, unknown>, now = NOW) {
  return nextDepartures({ schedule, live: NO_LIVE, buses: NO_LIVE, alerts: NO_LIVE, now }, nextDeparturesInput.parse(input));
}

function times(input: Record<string, unknown>) {
  return departures(input).departures.map((departure) => departure.departure_time);
}

function errorCode(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error.code;
    throw error;
  }
  assert.fail('expected a ToolError');
}

describe('next_departures', () => {
  test('lists scheduled departures across every platform of a stop code, soonest first', () => {
    const result = departures({ stop_code: '3009', limit: 2 });
    assert.equal(result.stop_name, 'RIDEAU');
    assert.deepEqual(result.live_check, NO_LIVE);
    assert.equal(result.reference_time, '2027-03-09T07:55:00-05:00');
    assert.deepEqual(result.departures, [
      {
        route: '95',
        mode: 'bus',
        headsign: 'Barrhaven Centre',
        status: 'scheduled',
        departure_time: '2027-03-09T08:00:00-05:00',
        scheduled_time: '2027-03-09T08:00:00-05:00',
        minutes_away: 5,
        platform: 'A',
        trip_id: '20270309:wk-0800',
        bus_notice: null,
        before_start_time: true,
        due_to_start: false,
      },
      {
        route: '1',
        mode: 'o-train',
        headsign: 'Blair',
        status: 'scheduled',
        departure_time: '2027-03-09T08:05:00-05:00',
        scheduled_time: '2027-03-09T08:05:00-05:00',
        minutes_away: 10,
        platform: '1',
        trip_id: '20270309:wk-0805',
        bus_notice: null,
        before_start_time: true,
        due_to_start: false,
      },
    ]);
  });

  test('before_start_time says the trip is due to leave its first stop after now, whatever time the list is counted from', () => {
    const now = Temporal.Instant.from('2027-03-09T13:02:00Z'); // 08:02 in Ottawa
    const listed = departures({ stop_code: '3009', at: '2027-03-09T07:55', limit: 2 }, now).departures;
    assert.deepEqual(
      listed.map((departure) => [departure.trip_id, departure.before_start_time]),
      [
        ['20270309:wk-0800', false],
        ['20270309:wk-0805', true],
      ],
    );
  });

  test('`at` with an offset and without one (Ottawa local) mean the same instant', () => {
    assert.deepEqual(times({ stop_code: '3009', at: '2027-03-09T12:55:00Z', limit: 1 }), ['2027-03-09T08:00:00-05:00']);
    assert.deepEqual(times({ stop_code: '3009', at: '2027-03-09T07:55', limit: 1 }), ['2027-03-09T08:00:00-05:00']);
  });

  test('skips stop times where boarding is not allowed (pickup_type=1)', () => {
    assert.deepEqual(times({ stop_code: '3009', at: '2027-03-09T08:55', limit: 1 }), ['2027-03-09T23:50:00-05:00']);
  });

  test('times past 24:00:00 fall on the next calendar day', () => {
    assert.deepEqual(times({ stop_code: '3009', at: '2027-03-09T23:55', limit: 1 }), ['2027-03-10T01:10:00-05:00']);
  });

  test("includes the previous service day's trips still running after midnight", () => {
    const result = departures({ stop_code: '3009', at: '2027-03-10T00:30', limit: 1 });
    assert.equal(result.departures[0]?.departure_time, '2027-03-10T01:10:00-05:00');
    assert.equal(result.departures[0]?.minutes_away, 40);
  });

  test('applies calendar_dates: a removed weekday service is gone and an added service runs', () => {
    // Wed 2027-03-10: WK removed, HOL added. Next is Thursday's first WK trip.
    assert.deepEqual(times({ stop_code: '3009', at: '2027-03-10T07:00', limit: 2 }), [
      '2027-03-10T12:00:00-05:00',
      '2027-03-11T08:00:00-05:00',
    ]);
  });

  test('when service has ended, continues into the next service day, skipping days without it', () => {
    const result = departures({ stop_code: '3009', route: '1', at: '2027-03-12T09:00', limit: 1 });
    assert.equal(result.departures[0]?.departure_time, '2027-03-14T10:00:00-04:00');
    assert.equal(result.departures[0]?.headsign, "Tunney's via Downtown");
  });

  test('filters by route short name across route_id variants', () => {
    const result = departures({ stop_code: '3009', route: '1', at: '2027-03-09T07:00', limit: 1 });
    assert.deepEqual(
      result.departures.map((departure) => [departure.route, departure.departure_time]),
      [['1', '2027-03-09T08:05:00-05:00']],
    );
  });

  test('uses "noon minus 12h" on the spring-forward day', () => {
    // Sun 2027-03-14: the service day starts at 23:00 EST on the 13th.
    assert.deepEqual(times({ stop_code: '3009', at: '2027-03-13T23:00', limit: 2 }), [
      '2027-03-14T00:30:00-05:00',
      '2027-03-14T10:00:00-04:00',
    ]);
  });

  test('uses "noon minus 12h" on the fall-back day', () => {
    // Sun 2027-11-07: the service day starts at 01:00 EDT, so 01:30:00 is the second 01:30 (EST).
    assert.deepEqual(times({ stop_code: '3009', at: '2027-11-07T00:00', limit: 2 }), [
      '2027-11-07T01:30:00-05:00',
      '2027-11-07T10:00:00-05:00',
    ]);
  });

  test('next_at pages through the departures one call with a larger limit returns, skipping none', () => {
    const key = ({ trip_id, departure_time }: { trip_id: string; departure_time: string }) => `${trip_id} ${departure_time}`;
    const all = departures({ stop_code: '3009', at: '2027-03-09T07:55', limit: 50 }).departures.map(key);
    assert.ok(all.length > 2);
    for (const limit of [1, 2]) {
      const seen: string[] = [];
      let at: string | null = '2027-03-09T07:55';
      while (at !== null && seen.length < all.length) {
        const page = departures({ stop_code: '3009', at, limit });
        assert.ok(page.departures.length <= limit);
        seen.push(...page.departures.map(key).filter((departure) => !seen.includes(departure)));
        at = page.next_at;
      }
      assert.deepEqual(seen.slice(0, all.length), all, `limit ${limit}`);
    }
  });

  test('next_at is null when no departure follows the page in the search window', () => {
    const end = departures({ stop_code: '3009', at: '2027-11-10T00:00', limit: 50 });
    assert.ok(end.departures.length > 0);
    assert.equal(end.next_at, null);
    const page = departures({ stop_code: '3009', at: '2027-11-10T00:00', limit: end.departures.length });
    assert.equal(page.next_at, null);
    assert.notEqual(departures({ stop_code: '3009', at: '2027-11-10T00:00', limit: end.departures.length - 1 }).next_at, null);
  });

  test('next_at is the time of the first departure past the page', () => {
    const [first, second] = departures({ stop_code: '3009', at: '2027-03-09T07:55', limit: 2 }).departures;
    assert.equal(departures({ stop_code: '3009', at: '2027-03-09T07:55', limit: 1 }).next_at, second!.departure_time);
    assert.notEqual(first!.departure_time, second!.departure_time);
  });

  test('next_at never repeats or stalls when departures share the exact same second', async () => {
    const city = await tinyCity({
      stops: { A: [0, 0], B: [1000, 0] },
      trips: [
        { route: '1', service: 'tuesday', calls: ['A 07:55', 'B 08:05'] },
        { route: '7', service: 'tuesday', calls: ['A 08:00', 'B 08:10'] },
        { route: '11', service: 'tuesday', calls: ['A 08:00', 'B 08:10'] },
        { route: '14', service: 'tuesday', calls: ['A 08:00', 'B 08:10'] },
        { route: '95', service: 'tuesday', calls: ['A 08:05', 'B 08:15'] },
      ],
    });
    const page = (at: string, limit: number) =>
      nextDepartures(
        { schedule: city.schedule, live: NO_LIVE, buses: NO_LIVE, alerts: NO_LIVE, now: NOW },
        nextDeparturesInput.parse({ ...city.stop('A'), at, limit }),
      );

    // Cut before the 08:00 tie group when earlier departures exist on the page.
    const first = page('2027-03-30T07:50', 2);
    assert.deepEqual(first.departures.map((d) => d.route), ['1']);
    assert.equal(first.next_at, '2027-03-30T08:00:00-04:00');

    // When more than `limit` departures share the first timestamp, keep the full tie group and advance past it.
    for (const limit of [1, 2]) {
      const seen: string[] = [];
      let at: string | null = '2027-03-30T08:00:00-04:00';
      let pages = 0;
      while (at !== null) {
        pages += 1;
        assert.ok(pages <= 5, `pagination stalled at ${at} for limit ${limit}`);
        const res = page(at, limit);
        const ids = res.departures.map((d) => `${d.route}@${d.departure_time}`);
        for (const id of ids) assert.equal(seen.includes(id), false, `duplicate ${id} for limit ${limit}`);
        seen.push(...ids);
        if (res.next_at !== null) {
          assert.ok(
            Temporal.Instant.compare(Temporal.Instant.from(res.next_at), Temporal.Instant.from(at)) > 0,
            `next_at ${res.next_at} did not advance past ${at}`,
          );
        }
        at = res.next_at;
      }
      assert.deepEqual(
        seen.sort(),
        [
          '11@2027-03-30T08:00:00-04:00',
          '14@2027-03-30T08:00:00-04:00',
          '7@2027-03-30T08:00:00-04:00',
          '95@2027-03-30T08:05:00-04:00',
        ],
      );
    }

    // Tied departures at the end of the search window return next_at: null.
    const endOnly = await tinyCity({
      stops: { A: [0, 0], B: [1000, 0] },
      trips: [
        { route: '7', service: 'tuesday', calls: ['A 08:00', 'B 08:10'] },
        { route: '11', service: 'tuesday', calls: ['A 08:00', 'B 08:10'] },
      ],
    });
    const endPage = nextDepartures(
      { schedule: endOnly.schedule, live: NO_LIVE, buses: NO_LIVE, alerts: NO_LIVE, now: NOW },
      nextDeparturesInput.parse({ ...endOnly.stop('A'), at: '2027-03-30T07:55', limit: 1 }),
    );
    assert.deepEqual(endPage.departures.map((d) => d.route).sort(), ['11', '7']);
    assert.equal(endPage.next_at, null);
  });

  test('a time outside the feed date range is an explicit error, not an empty list', () => {
    assert.equal(errorCode(() => departures({ stop_code: '3009', at: '2027-03-01T08:00' })), 'OUT_OF_FEED_RANGE');
    assert.equal(errorCode(() => departures({ stop_code: '3009', at: '2027-11-11T08:00' })), 'OUT_OF_FEED_RANGE');
  });

  test('defaults to the injected now', () => {
    assert.equal(departures({ stop_code: '3009' }, Temporal.Instant.from('2027-03-09T13:00:00Z')).reference_time, '2027-03-09T08:00:00-05:00');
  });

  test('rejects unknown stops, unserved routes and unreadable times', () => {
    assert.equal(errorCode(() => departures({ stop_code: '4444' })), 'UNKNOWN_STOP');
    assert.equal(errorCode(() => departures({ stop_code: '3009', route: '7' })), 'UNKNOWN_ROUTE');
    assert.equal(errorCode(() => departures({ stop_code: '3009', at: 'tomorrow' })), 'INVALID_INPUT');
  });

  test('writes the note and the errors in French when asked, and leaves the English alone', () => {
    const fr = departures({ stop_code: '3009', language: 'fr' });
    const en = departures({ stop_code: '3009' });
    assert.match(fr.note, /^Heures de l’horaire/);
    assert.match(en.note, /^Scheduled times from the timetable/);
    assert.match(departures({ stop_code: '3009', at: '2027-03-09T07:55', limit: 1, language: 'fr' }).note, /^Heures de l’horaire/);
    const message = (run: () => unknown, language: 'en' | 'fr') => {
      try {
        run();
      } catch (error) {
        if (error instanceof ToolError) return toolErrorText(error, language);
      }
      return assert.fail('expected a ToolError');
    };
    const unknownStop = () => departures({ stop_code: '4444', language: 'fr' });
    assert.equal(message(unknownStop, 'en'), 'UNKNOWN_STOP: No OC Transpo stop has code 4444. Use find_stop to look it up.');
    assert.equal(message(unknownStop, 'fr'), 'UNKNOWN_STOP: Aucun arrêt d’OC Transpo n’a le code 4444. Utilisez find_stop pour le trouver.');
    assert.match(message(() => departures({ stop_code: '3009', route: '7' }), 'fr'), /^UNKNOWN_ROUTE: La ligne 7 n’est pas à l’horaire à l’arrêt 3009\. Lignes à cet arrêt : /);
    assert.match(message(() => departures({ stop_code: '3009', at: 'tomorrow' }), 'fr'), /^INVALID_INPUT: « tomorrow » n’est pas une date-heure ISO 8601/);
    assert.match(message(() => departures({ stop_code: '3009', at: '2020-01-01T08:00' }), 'fr'), /^OUT_OF_FEED_RANGE: L’horaire chargé couvre du /);
  });

  test('without a schedule database, names the command that builds it', () => {
    assert.throws(
      () => nextDepartures({ schedule: null, live: NO_LIVE, buses: NO_LIVE, alerts: NO_LIVE, now: NOW }, nextDeparturesInput.parse({ stop_code: '3009' })),
      (error) => error instanceof ToolError && error.code === 'NO_DATABASE' && error.message.includes('bun run build:gtfs'),
    );
  });
});
