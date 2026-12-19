import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { describe, test } from 'node:test';
import { openSchedule, type Schedule } from '../src/schedule/schedule.ts';
import { StopCodeSchema } from '../src/schedule/stop-code.ts';

/**
 * Spot-checks of the real OC Transpo timetable against facts published outside this repository, so a bug in the
 * GTFS importer cannot hide behind the importer's own output. They need the real feed, so they run only when
 * `TRIP_PROPERTIES_DB` names a `gtfs.sqlite` built by `bun run build:gtfs`.
 *
 * Each fact says where it came from. Hours and frequencies are OC Transpo's. The OC Transpo pages answered 403 to
 * a direct fetch on 2026-12-18, so their wording was read from search-result summaries of those pages, retrieved
 * that day. The station list and the peak frequency are from Wikipedia, also retrieved 2026-12-18.
 *
 * Published hours bound the first and last trip; they are not exact trip times, so the bounds are the published
 * hours and a short margin. A feed whose rules change (a new pick, a new line) can legitimately fail one of
 * these. Then the page has changed: read it again before editing the number.
 */

const realDb = process.env['TRIP_PROPERTIES_DB'];
const skip = !realDb || !existsSync(realDb) ? 'set TRIP_PROPERTIES_DB to a gtfs.sqlite built from the OC Transpo feed' : false;

const TUNNEYS_PASTURE = StopCodeSchema.parse('3011');
const BAYVIEW = StopCodeSchema.parse('3060');
const HOUR = 3600;

/** A feed's first date can sit in a holiday week, so look a month in. */
function dateOf(schedule: Schedule, weekday: number): Temporal.PlainDate {
  let date = schedule.feedStart.add({ days: 31 });
  while (date.dayOfWeek !== weekday) date = date.add({ days: 1 });
  assert.ok(Temporal.PlainDate.compare(date, schedule.feedEnd) <= 0, `${date} is after the feed ends`);
  return date;
}

function departures(schedule: Schedule, code: typeof BAYVIEW, route: string, date: Temporal.PlainDate) {
  const found = schedule.departures({ code, serviceDate: date, fromSecs: 0, toSecs: 30 * HOUR, limit: 5000, route });
  assert.ok(found.length > 0, `no departures of route ${route} from ${code} on ${date}`);
  return found;
}

describe('the real timetable against published facts', { skip }, () => {
  const schedule = skip ? null : openSchedule(realDb!);

  test('Line 1 runs Monday to Thursday from 5 am to 1 am', () => {
    // Source: OC Transpo, Line 1 page, "Monday to Thursday 5 a.m. to 1 a.m."
    // https://www.octranspo.com/en/our-services/o-train-network/line-1/ (retrieved 2026-12-18)
    assert.equal(schedule!.stop(TUNNEYS_PASTURE)?.name, "TUNNEY'S PASTURE");
    const found = departures(schedule!, TUNNEYS_PASTURE, '1', dateOf(schedule!, 2));
    assert.ok(found[0]!.secs >= 5 * HOUR && found[0]!.secs <= 5 * HOUR + 15 * 60, `first train at ${found[0]!.secs}`);
    const last = found.at(-1)!.secs;
    assert.ok(last <= 25 * HOUR && last >= 24 * HOUR + 30 * 60, `last train at ${last}`);
  });

  test('Line 1 runs on Saturday from 6 am to 2 am', () => {
    // Source: same OC Transpo Line 1 page, "Saturday 6 a.m. to 2 a.m."
    // https://www.octranspo.com/en/our-services/o-train-network/line-1/ (retrieved 2026-12-18)
    const found = departures(schedule!, TUNNEYS_PASTURE, '1', dateOf(schedule!, 6));
    assert.ok(found[0]!.secs >= 6 * HOUR && found[0]!.secs <= 6 * HOUR + 15 * 60, `first train at ${found[0]!.secs}`);
    const last = found.at(-1)!.secs;
    assert.ok(last <= 26 * HOUR && last >= 25 * HOUR, `last train at ${last}`);
  });

  test('Line 2 runs on weekdays from 6 am to midnight, about every 12 minutes', () => {
    // Source: OC Transpo, Line 2 page, "Monday to Friday 6 am - midnight ... approximately every 12 minutes"
    // https://www.octranspo.com/en/our-services/o-train-network/line-2 (retrieved 2026-12-18)
    assert.equal(schedule!.stop(BAYVIEW)?.name, 'BAYVIEW');
    const found = departures(schedule!, BAYVIEW, '2', dateOf(schedule!, 2));
    assert.ok(found[0]!.secs >= 6 * HOUR && found[0]!.secs <= 6 * HOUR + 30 * 60, `first train at ${found[0]!.secs}`);
    assert.ok(found.at(-1)!.secs <= 24 * HOUR, `last train at ${found.at(-1)!.secs}`);
    const midday = found.filter(({ secs }) => secs >= 10 * HOUR && secs < 15 * HOUR).map(({ secs }) => secs);
    for (let i = 1; i < midday.length; i++) {
      const gap = midday[i]! - midday[i - 1]!;
      assert.ok(gap >= 10 * 60 && gap <= 14 * 60, `gap of ${gap} s before ${midday[i]}`);
    }
  });

  test('Line 1 has 13 stations and peak trains come every 5 minutes or better', () => {
    // Source: Wikipedia, Line 1 (Ottawa): 13 stations, Tunney's Pasture to Blair; "every 5 minutes or better
    // during peak hours". Its "less than 25 minutes" end to end is not checked: the feed has 26.8 minutes midday and nothing else confirms either.
    // https://en.wikipedia.org/wiki/Line_1_(Ottawa) (retrieved 2026-12-18)
    const names = ["TUNNEY'S PASTURE", 'BAYVIEW', 'PIMISI', 'LYON', 'PARLIAMENT', 'RIDEAU', 'UOTTAWA', 'LEES', 'HURDMAN', 'TREMBLAY', 'ST-LAURENT', 'CYRVILLE', 'BLAIR'];
    const line1 = schedule!.stops.filter(({ routes }) => routes.some(({ route, mode }) => route === '1' && mode === 'o-train'));
    // Bayview is shared with Line 2, so its code is not Line 1's own, but it is listed under both routes.
    assert.deepEqual(
      line1.map(({ name }) => name.split(' ~ ')[0]).toSorted(),
      names.toSorted(),
    );
    const date = dateOf(schedule!, 2);
    const found = departures(schedule!, TUNNEYS_PASTURE, '1', date);
    const peak = found.filter(({ secs }) => secs >= 7 * HOUR && secs < 9 * HOUR).map(({ secs }) => secs);
    for (let i = 1; i < peak.length; i++) assert.ok(peak[i]! - peak[i - 1]! <= 5 * 60, `peak gap of ${peak[i]! - peak[i - 1]!} s`);
  });
});
