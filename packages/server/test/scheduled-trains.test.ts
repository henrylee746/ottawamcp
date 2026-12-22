import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { scheduledTrains } from '../src/live/scheduled-trains.ts';
import { place, tinyCity } from './tiny-city.ts';

/** 3 km east at 10 m/s, two minutes at B, then 3 km north. The R1 bus drives the same way at the same times. */
const { schedule } = await tinyCity({
  stops: { A: [0, 0], B: [3000, 0], C: [3000, 3000] },
  trips: [
    { route: 'L1', calls: ['A 08:00', 'B 08:05-08:07', 'C 08:12'], along: [[0, 0], [3000, 0], [3000, 3000]] },
    { route: 'R1', calls: ['A 08:00', 'B 08:05-08:07', 'C 08:12'], along: [[0, 0], [3000, 0], [3000, 3000]] },
    { route: 'L1', service: 'tuesday', calls: ['A 23:58', 'B 24:03', 'C 24:08'], along: [[0, 0], [3000, 0], [3000, 3000]] },
  ],
});

const TUESDAY = '2027-03-09';

/** The trains at `time`, each track as [seconds after `time`, metres east, metres north]. */
function trainsAt(time: string, date = TUESDAY) {
  const now = Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime('America/Toronto').toInstant();
  const origin = place([0, 0]);
  const unit = place([1000, 1000]);
  return scheduledTrains(schedule, now).map(({ id, line, track }) => ({
    id,
    line,
    track: track.map(([seconds, , lon, lat]) => [
      Math.round(seconds - now.epochMilliseconds / 1000),
      ((lon - origin.longitude) / (unit.longitude - origin.longitude)) * 1000,
      ((lat - origin.latitude) / (unit.latitude - origin.latitude)) * 1000,
    ]),
  }));
}

function near(actual: number[][] | undefined, expected: number[][]) {
  assert.ok(actual);
  assert.equal(actual.length, expected.length, JSON.stringify(actual));
  for (const [i, values] of expected.entries()) {
    for (const [j, value] of values.entries()) assert.ok(Math.abs(actual[i]![j]! - value) < 10, JSON.stringify(actual));
  }
}

describe('scheduled trains', () => {
  test('a train between stations is where the timetable puts it, and a bus on the same path is left out', () => {
    const trains = trainsAt('08:02');
    assert.deepEqual(trains.map(({ id, line }) => [id, line]), [['20270309:trip0', 'L1']]);
    near(trains[0]?.track, [[-60, 600, 0], [180, 3000, 0]]);
  });

  test('a train waits at its station, then follows the corner', () => {
    near(trainsAt('08:06')[0]?.track, [[-60, 3000, 0], [60, 3000, 0], [180, 3000, 1200]]);
  });

  test('a train that leaves soon has a track from its departure, and one that leaves later has none', () => {
    near(trainsAt('07:58')[0]?.track, [[120, 0, 0], [180, 600, 0]]);
    assert.deepEqual(trainsAt('07:56'), []);
  });

  test('a track ends at the last arrival, and the train is gone from then on', () => {
    near(trainsAt('08:11')[0]?.track, [[-60, 3000, 1800], [60, 3000, 3000]]);
    assert.deepEqual(trainsAt('08:12'), []);
  });

  test("yesterday's last train is still running after midnight", () => {
    const trains = trainsAt('00:04', '2027-03-10');
    assert.deepEqual(trains.map(({ id }) => id), ['20270309:trip2']);
    near(trains[0]?.track, [[-60, 3000, 0], [180, 3000, 2400]]);
    // Monday had no such trip.
    assert.deepEqual(trainsAt('00:04', TUESDAY), []);
  });
});
