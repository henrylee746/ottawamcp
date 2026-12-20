import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { axisFor, labelWidth, type RulerOption, segmentsOf } from '../src/ruler.ts';

const at = (clock: string) => `2026-12-18T${clock}:00-05:00`;
const option = (...legs: string[]): RulerOption => {
  const parsed = legs.map((leg) => {
    const [what = '', depart = '', arrive = ''] = leg.split(' ');
    return what === 'walk' || what === 'bike'
      ? { kind: what as 'walk' | 'bike', depart: at(depart), arrive: at(arrive) }
      : { kind: 'ride' as const, route: what, depart: at(depart), arrive: at(arrive) };
  });
  return { leave_at: parsed[0]!.depart, arrive_at: parsed.at(-1)!.arrive, legs: parsed };
};
const clocks = (times: readonly { time: number }[]) => times.map(({ time }) => new Date(time - 5 * 3_600_000).toISOString().slice(11, 16));

describe('the shared axis', () => {
  test('runs from the first departure to the last arrival of all options', () => {
    const axis = axisFor([option('61 08:10 08:40'), option('75 08:20 09:10')], at('06:00'), 360);
    assert.equal(axis.x(at('08:10')), 0);
    assert.equal(axis.x(at('09:10')), 360);
    assert.equal(axis.x(at('08:40')), 180);
  });

  test('starts at the requested time when that is close, and leaves it out when it is far', () => {
    const options = [option('61 08:10 08:50')];
    const near = axisFor(options, at('08:00'), 300);
    assert.equal(near.requested, 0);
    assert.equal(near.x(at('08:10')), 60);
    assert.equal(axisFor(options, at('05:00'), 300).requested, null);
  });

  test('shows a deadline after the last arrival', () => {
    const axis = axisFor([option('61 08:10 08:50')], at('09:00'), 300);
    assert.equal(axis.requested, 300);
    assert.equal(axis.x(at('08:50')), 240);
  });

  test('puts ticks on round Ottawa times, few enough for the width', () => {
    assert.deepEqual(clocks(axisFor([option('61 08:07 08:33')], at('06:00'), 360).ticks), ['08:10', '08:15', '08:20', '08:25', '08:30']);
    assert.deepEqual(clocks(axisFor([option('61 08:07 18:33')], at('01:00'), 300).ticks), ['10:00', '12:00', '14:00', '16:00', '18:00']);
  });

  test('keeps multi-hour ticks on even Ottawa local hours across DST transitions', () => {
    const localClock = (time: number) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(time);
    const springForward: RulerOption = {
      leave_at: '2026-03-08T00:10:00-05:00',
      arrive_at: '2026-03-08T10:30:00-04:00',
      legs: [{ kind: 'ride', route: '1', depart: '2026-03-08T00:10:00-05:00', arrive: '2026-03-08T10:30:00-04:00' }],
    };
    assert.deepEqual(axisFor([springForward], '2026-03-08T00:10:00-05:00', 300).ticks.map((t) => localClock(t.time)), ['04:00', '06:00', '08:00', '10:00']);

    const fallBack: RulerOption = {
      leave_at: '2026-11-01T00:10:00-04:00',
      arrive_at: '2026-11-01T08:30:00-05:00',
      legs: [{ kind: 'ride', route: '1', depart: '2026-11-01T00:10:00-04:00', arrive: '2026-11-01T08:30:00-05:00' }],
    };
    assert.deepEqual(axisFor([fallBack], '2026-11-01T00:10:00-04:00', 300).ticks.map((t) => localClock(t.time)), ['02:00', '04:00', '06:00', '08:00']);
  });
});

describe('the segments of an option', () => {
  test('are its walks, rides and the waits between them, without gaps or overlaps', () => {
    const trip = option('walk 08:00 08:06', '61 08:10 08:30', 'walk 08:30 08:34', '1 08:34 09:00');
    const segments = segmentsOf(trip, axisFor([trip], at('08:00'), 600));
    assert.deepEqual(
      segments.map(({ kind, x, width }) => [kind, Math.round(x), Math.round(width)]),
      [
        ['walk', 0, 60],
        ['wait', 60, 40],
        ['ride', 100, 200],
        ['walk', 300, 40],
        ['ride', 340, 260],
      ],
    );
  });

  test('keeps bike legs distinct from walks and waits', () => {
    const trip = option('bike 08:00 08:06', '61 08:10 08:30', 'walk 08:30 08:34', '1 08:34 09:00');
    const segments = segmentsOf(trip, axisFor([trip], at('08:00'), 600));
    assert.deepEqual(
      segments.map(({ kind, x, width }) => [kind, Math.round(x), Math.round(width)]),
      [
        ['bike', 0, 60],
        ['wait', 60, 40],
        ['ride', 100, 200],
        ['walk', 300, 40],
        ['ride', 340, 260],
      ],
    );
  });

  test('move a route number outside a ride too short for it, and keep crowded numbers apart and on the strip', () => {
    const trip = option('198 08:00 08:01', '98 08:02 08:03', '646 08:04 08:05', '61 08:05 10:00');
    const axis = axisFor([trip], at('08:00'), 343);
    const rides = segmentsOf(trip, axis).filter((segment) => segment.kind === 'ride');
    assert.deepEqual(rides.map((ride) => ride.outside !== null), [true, true, true, false]);
    const labels = rides.flatMap((ride) => (ride.outside === null ? [] : [{ left: ride.outside, right: ride.outside + labelWidth(ride.route) }]));
    assert.ok(labels[0]!.left >= 0);
    assert.ok(labels.at(-1)!.right <= 343);
    for (const [i, label] of labels.entries()) assert.ok(i === 0 || label.left > labels[i - 1]!.right);
  });

  test('keep the number of a short last ride inside the right edge', () => {
    const trip = option('61 08:00 09:58', '646 09:59 10:00');
    const last = segmentsOf(trip, axisFor([trip], at('08:00'), 343)).at(-1);
    assert.ok(last?.kind === 'ride' && last.outside !== null && last.outside + labelWidth('646') <= 343);
  });
});
